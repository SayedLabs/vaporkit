-- Quick Notes: tiny file storage. Everything lives in <Steam>/millennium-quick-notes/
-- (never in Millennium's own config, which Millennium's UI loads). No network.
local logger     = require("logger")
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")
local account    = require("account")

-- the JSON module is only loaded the first time a file has to be checked (keeps memory low)
local json = false
local function json_lib()
    if json == false then
        local okj, j = pcall(require, "json")
        if not okj then okj, j = pcall(require, "cjson") end
        json = okj and j or nil
    end
    return json
end

-- free big strings (the notes file) right away instead of letting them pile up
local function tidy() collectgarbage("collect") end

local MAX_NOTES = 4000000
local DIR = nil
local backed_up = false -- one backup per Steam session (the notes as they were when Steam started)

local function data_dir()
    if not DIR then
        DIR = fs.join(millennium.steam_path(), "millennium-quick-notes")
        fs.create_directories(DIR)
    end
    return DIR
end

-- the notes and their copies are one account's; the settings are for everyone on this PC
local SHARED = { ["settings.json"] = true, ["settings.tmp"] = true }
local function home() return account.dir(data_dir()) end
local function path(name) return fs.join(SHARED[name] and data_dir() or home(), name) end

--- "" when the file is missing; nil when it exists but can't be read or is empty (locked, cut short...)
local function read(name)
    local p = path(name)
    if not fs.exists(p) then return "" end
    local ok, v = pcall(utils.read_file, p)
    if ok and type(v) == "string" and v:match("%S") then return v end
    return nil
end

local function write(name, text)
    local ok, res, err = pcall(utils.write_file, path(name), text)
    if not ok or res == nil or res == false then
        logger:error("Quick Notes: could not write " .. name .. ": " .. tostring(err or res))
        return false
    end
    return true
end

--- true when the text is a JSON object we can read back
local function valid(text)
    if type(text) ~= "string" or not text:match("^%s*{") then return false end
    local j = json_lib()
    if not j then return text:match("}%s*$") ~= nil end
    local ok, v = pcall(j.decode, text)
    return ok and type(v) == "table"
end

local function copy_aside(name, prefix)
    if not fs.exists(path(name)) then return true end
    -- already set aside once (same size)? don't pile up copies at every Steam start
    local oks, size = pcall(fs.file_size, path(name))
    local okl, list = pcall(fs.list, home())
    if oks and okl and type(list) == "table" then
        for _, e in ipairs(list) do
            if e.is_file and e.name:sub(1, #prefix + 1) == prefix .. "-" and e.size == size then return true end
        end
    end
    local okc, copied = pcall(fs.copy, path(name), path(prefix .. "-" .. tostring(math.floor(utils.time())) .. ".json"))
    return (okc and copied) and true or false
end

local first_fail = nil
local fell_back = false -- notes.json couldn't be read at start: never let it replace notes.bak.json this session
account.on_change(function() backed_up, first_fail, fell_back = false, nil, false end)

--- All notes as a JSON string ("" only when there are truly no notes yet).
--- If notes.json is damaged, empty or locked, a good copy is used instead (marked "restored").
---@return string
local function notes_get()
    local v = read("notes.json")
    if valid(v) then first_fail = nil; return v end
    -- a file with content that just couldn't be read right now (scan, sync, lock): ask the panel to retry first
    if v == nil then
        local okz, size = pcall(fs.file_size, path("notes.json"))
        first_fail = first_fail or utils.time()
        -- keep asking the panel to wait for up to a minute (it stays read-only meanwhile)
        if okz and type(size) == "number" and size > 0 and utils.time() - first_fail < 60 then
            local okr, raw = pcall(utils.read_file, path("notes.json"))
            if okr and valid(raw) then first_fail = nil; return raw end
            return "ERR"
        end
    end
    local copies = { "notes.tmp", "notes.bak.json", "notes.bak-2.json", "notes.bak-3.json", "notes.before-delete-1.json" }
    local any = false
    for _, name in ipairs(copies) do any = any or fs.exists(path(name)) end
    if v == "" and not any then return "" end -- first run
    for _, name in ipairs(copies) do
        local b = read(name)
        if valid(b) and b:match("^%s*{%s*\"") then
            logger:warn("Quick Notes: notes.json can't be read, using " .. name)
            fell_back = true
            backed_up = false -- the next save sets the unread notes.json aside first
            return (b:gsub("^%s*{", '{"restored":true,', 1))
        end
    end
    -- no good copy anywhere: if notes.json is there but empty or damaged (not just locked), set it aside
    -- byte for byte and start fresh, so the plugin doesn't stay read-only for good
    local okr, raw = pcall(utils.read_file, path("notes.json"))
    if okr and type(raw) == "string" and copy_aside("notes.json", "notes.unread") then
        logger:warn("Quick Notes: notes.json is damaged and there is no backup; it was set aside")
        fell_back = true
        backed_up = false
        return '{"restored":true,"fresh":true,"v":1,"games":{}}'
    end
    -- can't even read it: never answer "no notes" here; the panel waits, tries again, and changes nothing
    return "ERR"
end

---@ffi
--- All notes as a JSON string ("" only when there are truly no notes yet; "ERR" = try again).
---@return string
function notesGet()
    if not home() then return "ERR" end
    local v = notes_get()
    tidy()
    return v
end

--- Keep the notes as they were when Steam started in notes.bak.json.
--- Anything damaged or not read this session is set aside under its own name, never over the backup.
local function backup()
    local old = read("notes.json")
    if old == "" then return true end
    if fell_back or not (old and valid(old)) then return copy_aside("notes.json", "notes.unread") end
    -- nothing changed since the last copy: keep the older copies as they are
    if read("notes.bak.json") == old then return true end
    -- write the new copy first; only when that worked, shift the older ones
    -- (notes.bak.json newest, then notes.bak-2.json, notes.bak-3.json)
    if not write("notes.bak.tmp", old) then return false end
    pcall(fs.remove, path("notes.bak-3.json"))
    if fs.exists(path("notes.bak-2.json")) then pcall(fs.rename, path("notes.bak-2.json"), path("notes.bak-3.json")) end
    if fs.exists(path("notes.bak.json")) then pcall(fs.rename, path("notes.bak.json"), path("notes.bak-2.json")) end
    local okc, renamed = pcall(fs.rename, path("notes.bak.tmp"), path("notes.bak.json"))
    return (okc and renamed) and true or false
end

---@ffi
--- Save all notes. The first save of each Steam session keeps the old file as notes.bak.json.
---@param text string
---@return boolean
function notesSet(text)
    text = tostring(text or "")
    if not home() or #text < 2 or #text > MAX_NOTES or text:sub(1, 1) ~= "{" then return false end
    if not backed_up then
        if not backup() then return false end -- could not keep a copy: don't overwrite anything
        backed_up = true
    end
    -- write to a temp file first, then swap, so a crash never leaves a half file
    if not write("notes.tmp", text) then return false end
    local okc, renamed = pcall(fs.rename, path("notes.tmp"), path("notes.json"))
    local done = (okc and renamed) and true or write("notes.json", text)
    text = nil
    tidy()
    return done
end

local KEPT = 5
local function kept(i) return path("notes.before-delete-" .. i .. ".json") end
local function aside(i) return path("notes.before-delete-" .. i .. ".tmp") end
local function move(from, to)
    local ok, done = pcall(fs.rename, from, to)
    return (ok and done) and true or false
end
--- copies that were moved aside go back to their own name (also after Steam was closed half-way)
local function put_back()
    for i = 1, KEPT do
        if fs.exists(aside(i)) and not fs.exists(kept(i)) then move(aside(i), kept(i)) end
    end
end

---@ffi
--- Before deleting a game's notes: keep a copy. The last 5 are kept (notes.before-delete-1.json is the newest).
--- The oldest one only goes when the new one is certain: a try that fails (a file held open) leaves all of them as they were.
---@return boolean
function notesBackup()
    if not home() then return false end
    if not fs.exists(path("notes.json")) then return true end
    put_back()
    -- the newest copy already holds exactly this (a delete that is tried again): don't push an older one out
    local now = read("notes.json")
    if now and now ~= "" and read("notes.before-delete-1.json") == now then return true end
    now = nil
    local new = path("notes.before-delete.tmp")
    pcall(fs.remove, new)
    local okc, copied = pcall(fs.copy, path("notes.json"), new)
    if not (okc and copied) then return false end
    for i = 1, KEPT do
        if fs.exists(kept(i)) and not move(kept(i), aside(i)) then
            put_back()
            pcall(fs.remove, new)
            return false
        end
    end
    if not move(new, kept(1)) then
        put_back()
        pcall(fs.remove, new)
        return false
    end
    for i = 1, KEPT - 1 do
        if fs.exists(aside(i)) then move(aside(i), kept(i + 1)) end
    end
    pcall(fs.remove, aside(KEPT))
    return true
end

---@ffi
---@return string
function settingsGet()
    local v = read("settings.json")
    if v == nil and fs.exists(path("settings.json")) then
        local okz, size = pcall(fs.file_size, path("settings.json"))
        if okz and size == 0 then return "" end -- cut short: settings aren't precious, start from defaults
    end
    return v or "ERR"
end

---@ffi
--- The colours chosen on the Price History page (its settings file), so every part of the suite looks the same. "" if not there.
---@return string
function sphSettings()
    local p = fs.join(millennium.steam_path(), "millennium-price-history", "settings.json")
    if not fs.exists(p) then return "" end
    local ok, v = pcall(utils.read_file, p)
    if ok and type(v) == "string" and #v < 50000 then return v end
    return ""
end

---@ffi
---@param text string
---@return boolean
function settingsSet(text)
    text = tostring(text or "")
    if #text > 20000 or text:sub(1, 1) ~= "{" then return false end
    if not write("settings.tmp", text) then return false end
    local okc, renamed = pcall(fs.rename, path("settings.tmp"), path("settings.json"))
    if okc and renamed then return true end
    return write("settings.json", text)
end

---@ffi
--- Write a readable copy of all notes to a text file and return its full path ("" on failure).
---@param text string
---@return string
function notesExport(text)
    text = tostring(text or "")
    if not home() or #text > MAX_NOTES then return "" end
    local done = write("notes-export.txt", text)
    text = nil
    tidy()
    if not done then return "" end
    return path("notes-export.txt")
end

return {}
