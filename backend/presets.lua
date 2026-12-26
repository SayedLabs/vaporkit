-- Profile Presets: saved looks of your Steam Community profile.
-- Everything lives in <Steam>/millennium-profile-presets/<steamid>/ (never in Millennium's own folders):
--   <id>.json       the preset itself (small: names, item ids and picture paths)
--   <id>.avatar     the uploaded avatar picture (base64), when it has one
--   <id>.showcases  the showcase form fields (JSON array), when it has them
-- Kept apart so the list of presets stays tiny. No network here: the profile page itself talks to Steam.
local logger     = require("logger")
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")

local MAX_FILE = 3000000 -- a preset with its picture is ~20-60 KB; this is only a sanity cap
local MAX_LIST = 400
local TRASH_KEEP = 60    -- files (a preset is 1-3 files)

local json = false
local function json_lib()
    if json == false then
        local okj, j = pcall(require, "json")
        if not okj then okj, j = pcall(require, "cjson") end
        json = okj and j or nil
    end
    return json
end

local function tidy() collectgarbage("collect") end

local ROOT = nil
local function root()
    if not ROOT then
        ROOT = fs.join(millennium.steam_path(), "millennium-profile-presets")
        pcall(fs.create_directories, ROOT)
    end
    return ROOT
end

local function exists(p)
    local ok, v = pcall(fs.exists, p)
    return ok and v == true
end

-- only digits: a 64-bit SteamID ("" when it isn't one)
local function sid_of(v)
    local s = tostring(v or ""):gsub("^id:", "")
    if s:match("^7656119%d+$") and #s <= 20 then return s end
    return ""
end

-- preset ids are made by the page: letters, digits, - and _ only
local function id_of(v)
    local s = tostring(v or "")
    if s:match("^[%w%-_]+$") and #s <= 40 then return s end
    return ""
end

local function account_dir(sid)
    local d = fs.join(root(), sid)
    pcall(fs.create_directories, d)
    return d
end

local function read(p)
    if not exists(p) then return "" end
    local ok, v = pcall(utils.read_file, p)
    if ok and type(v) == "string" then return v end
    return nil
end

local function valid(text, open)
    open = open or "{"
    local close = open == "{" and "}" or "]"
    if type(text) ~= "string" or text:sub(1, 1) ~= open or not text:match("%" .. close .. "%s*$") then return false end
    local j = json_lib()
    if not j then return true end
    local ok, v = pcall(j.decode, text)
    return ok and type(v) == "table"
end

-- temp file first, then swap, so Steam closing mid-save never leaves half a file
local function write_safe(p, text)
    local tmp = p .. ".tmp"
    pcall(fs.remove, tmp)
    local okw = pcall(utils.write_file, tmp, text)
    if not okw or read(tmp) ~= text then
        pcall(fs.remove, tmp)
        return false
    end
    local okr, moved = pcall(fs.rename, tmp, p)
    if okr and moved ~= false and read(p) == text then return true end
    -- some systems won't rename over a file: keep the old one aside until the new one is in place
    local old = p .. ".old"
    pcall(fs.remove, old)
    if exists(p) then pcall(fs.rename, p, old) end
    okr, moved = pcall(fs.rename, tmp, p)
    if okr and moved ~= false and read(p) == text then
        pcall(fs.remove, old)
        return true
    end
    if exists(old) and not exists(p) then pcall(fs.rename, old, p) end
    pcall(fs.remove, tmp)
    return false
end

local function trash_dir(sid)
    local t = fs.join(account_dir(sid), "trash")
    pcall(fs.create_directories, t)
    return t
end

-- copy a preset's files to the trash; false if the main file could not be copied
local function to_trash(sid, id)
    local d, t = account_dir(sid), trash_dir(sid)
    local stamp = tostring(math.floor(utils.time()))
    local dest = fs.join(t, id .. "-" .. stamp .. ".json")
    local okc, copied = pcall(fs.copy, fs.join(d, id .. ".json"), dest)
    if not okc or copied == false or not exists(dest) then return false end
    for _, ext in ipairs({ "avatar", "showcases" }) do
        local f = fs.join(d, id .. "." .. ext)
        if exists(f) then pcall(fs.copy, f, fs.join(t, id .. "-" .. stamp .. "." .. ext)) end
    end
    -- keep the trash small: whole presets (all files of one copy) go, oldest first
    local okl, list = pcall(fs.list, t)
    if okl and type(list) == "table" and #list > TRASH_KEEP then
        local groups, order, count = {}, {}, 0
        for _, e in ipairs(list) do
            local n = tostring(e.name or "")
            local g = e.is_file and n:match("^(.-%-%d+)%.%a+$")
            if g then
                if not groups[g] then groups[g] = {}; order[#order + 1] = g end
                table.insert(groups[g], n)
                count = count + 1
            end
        end
        local function stamp_of(g) return tonumber(g:match("%-(%d+)$")) or 0 end
        table.sort(order, function(a, b) return stamp_of(a) < stamp_of(b) end)
        for _, g in ipairs(order) do
            if count <= TRASH_KEEP then break end
            for _, n in ipairs(groups[g]) do pcall(fs.remove, fs.join(t, n)); count = count - 1 end
        end
    end
    return true
end

-- the id inside a preset file must match its file name (a hand-copied file could not be deleted otherwise)
local function same_id(text, id)
    local j = json_lib()
    if j then
        local ok, v = pcall(j.decode, text)
        return ok and type(v) == "table" and v.id == id
    end
    return text:find('"id":"' .. id .. '"', 1, true) ~= nil
end

---@ffi
--- Every preset of this account as a JSON array of the small preset files (no pictures, no showcase fields).
--- "[]" when there are none, "ERR" when the folder can't be read.
---@param sid string
---@return string
function ppList(sid)
    sid = sid_of(sid)
    if sid == "" then return "ERR" end
    local d = account_dir(sid)
    local ok, list = pcall(fs.list, d)
    if not ok or type(list) ~= "table" then return "ERR" end
    local parts, n = {}, 0
    for _, e in ipairs(list) do
        local name = tostring(e.name or "")
        -- a save cut off between its two renames leaves only "<id>.json.old": put it back
        local base = e.is_file and name:match("^([%w%-_]+%.json)%.old$")
        if base and not exists(fs.join(d, base)) then
            pcall(fs.rename, fs.join(d, name), fs.join(d, base))
            name = base
        end
        if e.is_file and name:match("^[%w%-_]+%.json$") and n < MAX_LIST then
            local v = read(fs.join(d, name))
            if valid(v) and same_id(v, name:sub(1, -6)) then
                n = n + 1
                parts[n] = v
            end
        end
    end
    local out = "[" .. table.concat(parts, ",") .. "]"
    parts = nil
    tidy()
    return out
end

---@ffi
--- Save (or replace) one preset. text = the preset JSON object.
--- avatar: base64 picture, "" = keep the saved one, "-" = none.
--- showcases: JSON array of the showcase form fields, "" = keep the saved ones, "-" = none.
--- Replacing a preset first copies the old one to the trash.
---@param sid string
---@param id string
---@param text string
---@param avatar string
---@param showcases string
---@return boolean
function ppSave(sid, id, text, avatar, showcases)
    sid, id = sid_of(sid), id_of(id)
    text, avatar, showcases = tostring(text or ""), tostring(avatar or ""), tostring(showcases or "")
    if sid == "" or id == "" or #text > MAX_FILE or not valid(text) then return false end
    if #avatar > MAX_FILE or not (avatar == "-" or avatar:match("^[%w%+/=]*$")) then return false end
    if #showcases > MAX_FILE or not (showcases == "" or showcases == "-" or valid(showcases, "[")) then return false end
    local d = account_dir(sid)
    local main = fs.join(d, id .. ".json")
    -- a new look replacing an old one: keep the old one in the trash
    -- (a rename or other small change to the preset file alone needs no copy)
    if exists(main) and (avatar ~= "" or showcases ~= "") and not to_trash(sid, id) then
        logger:warn("Profile Presets: could not keep a copy of " .. id .. " before replacing it")
    end
    -- picture and showcases go to ".new" files first; only once the preset file is saved do they take
    -- the place of the old ones, so a failure leaves the whole preset as it was
    local staged = {}
    local function unstage() for _, st in ipairs(staged) do pcall(fs.remove, st[1] .. ".new") end end
    for _, pair in ipairs({ { "avatar", avatar }, { "showcases", showcases } }) do
        local f, v = fs.join(d, id .. "." .. pair[1]), pair[2]
        if v ~= "" and v ~= "-" then
            if not write_safe(f .. ".new", v) then
                logger:error("Profile Presets: could not save the " .. pair[1] .. " of " .. id)
                unstage()
                return false
            end
            staged[#staged + 1] = { f, v }
        end
    end
    if not write_safe(main, text) then
        logger:error("Profile Presets: could not save preset " .. id)
        unstage()
        return false
    end
    for _, st in ipairs(staged) do
        local okr, moved = pcall(fs.rename, st[1] .. ".new", st[1])
        if not (okr and moved ~= false and read(st[1]) == st[2]) then write_safe(st[1], st[2]) end
        pcall(fs.remove, st[1] .. ".new")
    end
    staged = nil
    if avatar == "-" then pcall(fs.remove, fs.join(d, id .. ".avatar")) end
    if showcases == "-" then pcall(fs.remove, fs.join(d, id .. ".showcases")) end
    text, avatar, showcases = nil, nil, nil
    tidy()
    return true
end

---@ffi
--- One extra part of a preset: "avatar" (base64 picture) or "showcases" (JSON array). "" when it has none.
---@param sid string
---@param id string
---@param part string
---@return string
function ppPart(sid, id, part)
    sid, id = sid_of(sid), id_of(id)
    if sid == "" or id == "" or (part ~= "avatar" and part ~= "showcases") then return "" end
    local f = fs.join(account_dir(sid), id .. "." .. part)
    -- a save cut off between its two renames leaves only "<file>.old": put it back
    if not exists(f) and exists(f .. ".old") then pcall(fs.rename, f .. ".old", f) end
    local v = read(f) or ""
    if part == "avatar" and not v:match("^[%w%+/=]*$") then return "" end
    if part == "showcases" and not valid(v, "[") then return "" end
    return v
end

---@ffi
--- Delete one preset. A copy goes to the trash folder first (trash=false skips that, for automatic
--- backups being tidied up). Nothing is deleted if that copy can't be made.
---@param sid string
---@param id string
---@param trash boolean
---@return boolean
function ppDelete(sid, id, trash)
    sid, id = sid_of(sid), id_of(id)
    if sid == "" or id == "" then return false end
    local d = account_dir(sid)
    local p = fs.join(d, id .. ".json")
    if exists(p) and trash ~= false and not to_trash(sid, id) then return false end
    -- the main file first: if it stays, the preset keeps its picture and showcases
    if exists(p) then
        local ok, removed = pcall(fs.remove, p)
        if not ok or removed == false or exists(p) then return false end
    end
    pcall(fs.remove, p .. ".old")
    for _, ext in ipairs({ "avatar", "showcases" }) do
        local f = fs.join(d, id .. "." .. ext)
        pcall(fs.remove, f)
        pcall(fs.remove, f .. ".old")
        pcall(fs.remove, f .. ".new")
    end
    return true
end

local function old_dir(sid) return fs.join(millennium.steam_path(), "millennium", "presets", sid) end

---@ffi
--- Presets made by the older "Profile Presets" plugin (<Steam>/millennium/presets/<steamid>/), without their
--- pictures, as a JSON array of {key, preset}. Nothing there is changed. "[]" if none.
---@param sid string
---@return string
function ppOldList(sid)
    sid = sid_of(sid)
    if sid == "" then return "[]" end
    local d = old_dir(sid)
    if not exists(d) then return "[]" end
    local ok, list = pcall(fs.list, d)
    if not ok or type(list) ~= "table" then return "[]" end
    local out = {}
    for _, e in ipairs(list) do
        local name = tostring(e.name or "")
        if not e.is_file and name:match("^[%w%-_]+$") and #out < 100 then
            local pj = read(fs.join(d, name, "preset.json"))
            -- each file is checked on its own, so one damaged file can't hide the others
            if valid(pj) and #pj < MAX_FILE then out[#out + 1] = '{"key":"' .. name .. '","preset":' .. pj .. '}' end
        end
    end
    local text = "[" .. table.concat(out, ",") .. "]"
    out = nil
    tidy()
    return text
end

---@ffi
--- The avatar picture (base64) of one preset of the older plugin, "" if none.
---@param sid string
---@param key string
---@return string
function ppOldAvatar(sid, key)
    sid, key = sid_of(sid), id_of(key)
    if sid == "" or key == "" then return "" end
    local v = (read(fs.join(old_dir(sid), key, "avatar.b64")) or ""):gsub("[\r\n]", "")
    if #v > MAX_FILE or not v:match("^[%w%+/=]*$") then return "" end
    return v
end

---@ffi
--- Write one preset to a file you can keep or share; returns the full path ("" on failure).
---@param name string
---@param text string
---@return string
function ppExport(name, text)
    text = tostring(text or "")
    if #text > MAX_FILE * 2 or not valid(text) then return "" end
    local safe = tostring(name or ""):gsub("[^%w%-_]", ""):sub(1, 40)
    if safe == "" then safe = "preset" end
    local d = fs.join(root(), "exports")
    pcall(fs.create_directories, d)
    local p = fs.join(d, safe .. "-" .. os.date("%Y%m%d-%H%M%S") .. ".json")
    local ok = pcall(utils.write_file, p, text)
    text = nil
    tidy()
    if ok and exists(p) then return p end
    return ""
end

---@ffi
--- Profile Presets settings ("" when never saved, "ERR" when the file can't be read).
---@return string
function ppSettingsGet()
    local p = fs.join(root(), "settings.json")
    local v = read(p)
    if v == "" then return "" end
    if valid(v) then return v end
    local b = read(p .. ".bak")
    if valid(b) then return b end
    return "ERR"
end

---@ffi
---@param text string
---@return boolean
function ppSettingsSet(text)
    text = tostring(text or "")
    if #text > 20000 or not valid(text) then return false end
    local p = fs.join(root(), "settings.json")
    if valid(read(p)) then
        pcall(fs.remove, p .. ".bak")
        pcall(fs.copy, p, p .. ".bak")
    end
    return write_safe(p, text)
end

return {}
