-- Playtime Insights backend: small JSON files + Steam's public store price APIs.
-- Files live in <Steam>/millennium-playtime-insights/ (never in Millennium's config):
--   settings.json                      shared by every account on this PC
--   <account>/history.json, ...        one folder per Steam account (named by a salted hash)
local logger     = require("logger")
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")
local http       = require("http")

local SHARED = { settings = true }
local PER_ACCOUNT = { history = true, prices = true, paid = true, purchases = true, country = true, manual = true }
local READ_ERROR = "!ERR"

local account = nil

local function root_dir()
    local dir = fs.join(millennium.steam_path(), "millennium-playtime-insights")
    fs.create_directories(dir)
    return dir
end

-- nil until the main window says which account is signed in: per-account files can't be
-- read or written before that, so two accounts' data never mix
local function account_dir()
    if not account then return nil end
    local dir = fs.join(root_dir(), account)
    fs.create_directories(dir)
    return dir
end

local function path_of(name, backup)
    name = tostring(name or "")
    local dir
    if SHARED[name] then dir = root_dir()
    elseif PER_ACCOUNT[name] then dir = account_dir()
    end
    if not dir then return nil end
    return fs.join(dir, name .. (backup and ".bak" or "") .. ".json")
end

local function read(p)
    if not p then return READ_ERROR end
    if not fs.exists(p) then return "" end
    local ok, raw = pcall(utils.read_file, p)
    if ok and type(raw) == "string" then
        -- an empty file (power cut while saving) is broken, not missing: the backup is used then
        if raw:match("^%s*$") then return "!EMPTY" end
        return raw
    end
    return READ_ERROR
end

--- Replace invalid UTF-8 bytes so the reply can always be sent as JSON.
local function sanitize_utf8(str)
    if type(str) ~= "string" then return "" end
    local out, n, i, len, start = {}, 0, 1, #str, 1
    local byte = string.byte
    while i <= len do
        local c = byte(str, i)
        local need
        if c < 0x80 then need = 0
        elseif c >= 0xC2 and c <= 0xDF then need = 1
        elseif c >= 0xE0 and c <= 0xEF then need = 2
        elseif c >= 0xF0 and c <= 0xF4 then need = 3
        else need = -1 end
        local ok = need >= 0 and i + need <= len
        if ok then
            for k = 1, need do
                local cc = byte(str, i + k)
                if cc < 0x80 or cc > 0xBF then ok = false break end
            end
        end
        if ok then
            i = i + need + 1
        else
            if i > start then n = n + 1; out[n] = str:sub(start, i - 1) end
            n = n + 1; out[n] = "?"
            i = i + 1
            start = i
        end
    end
    if start == 1 then return str end
    if start <= len then n = n + 1; out[n] = str:sub(start) end
    return table.concat(out)
end

---@ffi
--- Which account's folder to use (a salted hash made by the frontend).
---@param key string
---@return boolean
function ptiSetAccount(key)
    key = tostring(key or "")
    if not key:match("^[%w]+$") or #key > 40 then return false end
    account = key
    return true
end

local function valid_salt(v)
    if type(v) ~= "string" then return nil end
    v = utils.trim(v)
    if v:match("^%x+$") and #v >= 16 then return v end
    return nil
end

---@ffi
--- A random value made once per PC, mixed into the account folder name (keeps the id out of the name).
---@return string
function ptiSalt()
    local p = fs.join(root_dir(), "salt.txt")
    local bak = fs.join(root_dir(), "salt.bak")
    local okB, vb = false, nil
    if fs.exists(bak) then okB, vb = pcall(utils.read_file, bak) end
    local saved = okB and valid_salt(vb) or nil
    if fs.exists(p) then
        -- never make a new one for a file that is only locked for a moment: "" = try again
        local ok, v = pcall(utils.read_file, p)
        local good = ok and valid_salt(v)
        if good then
            -- second copy for older installs that don't have one yet
            if not saved then pcall(utils.write_file, bak, good) end
            return good
        end
        if not ok or type(v) ~= "string" then return "" end
        -- empty or damaged (power cut): keep it aside, then use the second copy or make a new one below
        -- one copy only (a fixed name): a call that has to try again must not add a file each time
        if not fs.exists(p .. ".bad") then pcall(fs.copy, p, p .. ".bad", false) end
    end
    -- second copy there but locked for a moment: try again rather than make a new one
    -- (a failed read can also come back as nil without an error)
    if fs.exists(bak) and not (okB and type(vb) == "string") then return "" end
    if saved then
        pcall(utils.write_file, p, saved)
        return saved
    end
    local t = {}
    utils.random_seed(utils.time_micro())
    for i = 1, 32 do t[i] = string.format("%x", utils.random_int(0, 15)) end
    local salt = table.concat(t)
    pcall(utils.write_file, p, salt)
    -- only use it once it's really saved (else every start would pick a new folder)
    local ok2, back = pcall(utils.read_file, p)
    if ok2 and type(back) == "string" and utils.trim(back) == salt then
        pcall(utils.write_file, bak, salt)
        return salt
    end
    return ""
end

---@ffi
--- When a data file last changed (0 if missing) - a cheap way to see that something new arrived.
---@param name string
---@return number
function ptiStamp(name)
    local p = path_of(name, false)
    if not p or not fs.exists(p) then return 0 end
    local ok, t = pcall(fs.last_write_time, p)
    return (ok and tonumber(t)) or 0
end

---@ffi
--- Read a data file. "" when missing, "!ERR" when it exists but can't be read.
---@param name string
---@return string
function ptiRead(name)
    return read(path_of(name, false))
end

---@ffi
--- Read the backup copy of a data file (the version before the last save).
---@param name string
---@return string
function ptiReadBackup(name)
    return read(path_of(name, true))
end

---@ffi
--- Write a data file safely: temp file first, previous version kept as .bak, then swapped in.
---@param name string
---@param json string
---@param keepBak boolean
---@return boolean
function ptiWrite(name, json, keepBak)
    local p = path_of(name, false)
    json = tostring(json or "")
    if not p or #json > 8000000 then return false end
    local tmp = p .. ".tmp"
    local ok, res = pcall(utils.write_file, tmp, json)
    if not ok or res == false or not fs.exists(tmp) or fs.file_size(tmp) ~= #json then
        pcall(fs.remove, tmp)
        return false
    end
    -- keepBak: restoring from the backup, so the (broken) main file must not replace it
    if fs.exists(p) and keepBak ~= true then
        -- refresh the backup (remove the old one first: copy may not overwrite)
        local bak = path_of(name, true)
        local okSize, size = pcall(fs.file_size, p)
        -- an empty or broken-short main file must never replace a good backup
        if okSize and tonumber(size) and tonumber(size) > 2 then
            if fs.exists(bak) then pcall(fs.remove, bak) end
            pcall(fs.copy, p, bak, false)
        end
    end
    local ok2, moved = pcall(fs.rename, tmp, p, false)
    if ok2 and moved ~= false and fs.exists(p) and not fs.exists(tmp) then return true end
    -- rename failed (file locked?): write in place and check it
    local ok3, res3 = pcall(utils.write_file, p, json)
    pcall(fs.remove, tmp)
    return ok3 and res3 ~= false and fs.exists(p) and fs.file_size(p) == #json
end

---@ffi
--- Delete the backup copy of a data file (after "forget" / "erase", so old data can't come back).
---@param name string
---@return boolean
function ptiDropBackup(name)
    local bak = path_of(name, true)
    if not bak then return false end
    if fs.exists(bak) then pcall(fs.remove, bak) end
    return not fs.exists(bak)
end

---@ffi
--- Keep a copy of a file that couldn't be read (<name>.bad-<time>.json) so nothing is lost.
---@param name string
---@return boolean
function ptiSetAside(name)
    local p = path_of(name, false)
    if not p or not fs.exists(p) then return false end
    local dest = (p:gsub("%.json$", "")) .. ".bad-" .. tostring(utils.time()) .. ".json"
    pcall(fs.copy, p, dest, false)
    return fs.exists(dest)
end

---@ffi
--- Save an export file into <account folder>/exports and return its full path ("" on failure).
--- name = "playtime-<what>-<date>.csv" or ".json"; text is written as it is (small: max 8 MB).
---@param name string
---@param text string
---@return string
function ptiExport(name, text)
    name = tostring(name or "")
    text = tostring(text or "")
    if not name:match("^playtime%-[%w%-]+%.csv$") and not name:match("^playtime%-[%w%-]+%.json$") then return "" end
    if #name > 80 or #text > 8000000 then return "" end
    local dir = account_dir()
    if not dir then return "" end
    dir = fs.join(dir, "exports")
    fs.create_directories(dir)
    local p = fs.join(dir, name)
    local tmp = p .. ".tmp"
    pcall(fs.remove, tmp)
    -- temp file first, exact size required: an older file of the same name never counts as saved
    local ok, res = pcall(utils.write_file, tmp, text)
    local okSize, size = pcall(fs.file_size, tmp)
    if not ok or res == false or not fs.exists(tmp) or not okSize or tonumber(size) ~= #text then
        pcall(fs.remove, tmp)
        return ""
    end
    -- the old file must go first (open in Excel = locked: then it's a failure, not a silent old copy)
    if fs.exists(p) then pcall(fs.remove, p) end
    if fs.exists(p) then
        pcall(fs.remove, tmp)
        return ""
    end
    local okR, moved = pcall(fs.rename, tmp, p)
    local okS, size2 = pcall(fs.file_size, p)
    if okR and moved ~= false and fs.exists(p) and not fs.exists(tmp) and okS and tonumber(size2) == #text then return p end
    pcall(fs.remove, tmp)
    return ""
end

local function get(url)
    local ok, res, err = pcall(http.request, url, {
        method = "GET",
        headers = { ["Accept"] = "application/json", ["Accept-Encoding"] = "identity" },
        timeout = 10,
        follow_redirects = true,
        user_agent = "PlaytimeInsights-Millennium/0.1",
    })
    if not ok then return { status = 0, body = "", error = tostring(res) } end
    if not res then return { status = 0, body = "", error = tostring(err) } end
    return { status = res.status or 0, body = sanitize_utf8(res.body or ""), error = "" }
end

---@ffi
--- Store prices for many apps (Steam's public appdetails API, price only).
--- ids = "10,20,30", cc = two-letter country or "" for Steam's own guess.
---@param ids string
---@param cc string
---@return table
function ptiPrices(ids, cc)
    ids = tostring(ids or "")
    cc = tostring(cc or "")
    if not ids:match("^[%d,]+$") or #ids > 2000 then return { status = 0, body = "", error = "bad ids" } end
    local url = "https://store.steampowered.com/api/appdetails?filters=price_overview&appids=" .. ids
    if cc:match("^%a%a$") then url = url .. "&cc=" .. cc end
    return get(url)
end

---@ffi
--- Which of these apps are free to play (Steam's public store API). ids = "10,20,30".
---@param ids string
---@param cc string
---@return table
function ptiFreeCheck(ids, cc)
    ids = tostring(ids or "")
    cc = tostring(cc or "")
    if not ids:match("^[%d,]+$") or #ids > 2000 then return { status = 0, body = "", error = "bad ids" } end
    local parts = {}
    for id in ids:gmatch("%d+") do parts[#parts + 1] = '{"appid":' .. id .. '}' end
    local country = cc:match("^%a%a$") and cc or "US"
    local input = '{"ids":[' .. table.concat(parts, ",") .. '],"context":{"language":"english","country_code":"' .. country .. '"},"data_request":{}}'
    return get("https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" .. utils.url_encode(input))
end

return {}
