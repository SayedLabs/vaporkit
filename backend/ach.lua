-- Achievement Helper: only stores small files. All achievement data comes from the Steam client itself.
-- Files live in <Steam>/millennium-achievement-helper/ (never in Millennium's own config).
local logger     = require("logger")
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")
local account    = require("account")

local function data_dir()
    local dir = fs.join(millennium.steam_path(), "millennium-achievement-helper")
    pcall(fs.create_directories, dir)
    return dir
end

local function safe_name(name)
    return (tostring(name or ""):gsub("[^%w_%-]", "_"))
end

-- "" only when the file really does not exist; any other failure returns ERR,
-- so the frontend never mistakes a locked or unreadable file for an empty one.
local ERR = "\1ERR"

-- the points and percentages are one account's; settings and diagnostics are for everyone on this PC
local function path_of(name)
    local dir = data_dir()
    if name == "progress.json" then dir = account.dir(dir) end
    return dir and fs.join(dir, name)
end

local function read(name)
    local path = path_of(name)
    if not path then return ERR end
    local okE, exists = pcall(fs.exists, path)
    if okE and exists == false then return "" end
    local ok, v = pcall(utils.read_file, path)
    if ok and type(v) == "string" then return v end
    return ERR
end

-- Write to a temp file first and read it back; only a complete copy is swapped in,
-- so a failed or cut-off write never touches the real file.
local function written(path, text)
    local ok, back = pcall(utils.read_file, path)
    return ok and back == text
end

local function write(name, text, limit)
    text = tostring(text or "")
    local path = path_of(name)
    if not path or #text > limit then return false end
    local tmp = path .. ".tmp"
    pcall(fs.remove, tmp)
    pcall(utils.write_file, tmp, text)
    if not written(tmp, text) then
        pcall(fs.remove, tmp)
        return false
    end
    local okR, renamed = pcall(fs.rename, tmp, path)
    if okR and renamed and written(path, text) then return true end
    -- rename not possible: plain overwrite, from a copy we know is good
    pcall(utils.write_file, path, text)
    if written(path, text) then
        pcall(fs.remove, tmp)
        return true
    end
    return false -- keep the verified .tmp copy on disk
end

---@ffi
--- Return the saved settings JSON string ("" when none).
---@return string
function achGetSettings()
    return read("settings.json")
end

---@ffi
--- Save the settings JSON string.
---@param json string
---@return boolean
function achSetSettings(json)
    return write("settings.json", json, 20000)
end

---@ffi
--- Read a small data file (cache or diagnostics). "" when missing.
---@param name string
---@return string
function achDataGet(name)
    return read(safe_name(name) .. ".json")
end

---@ffi
--- Write a small data file (cache or diagnostics), at most 2 MB.
---@param name string
---@param json string
---@return boolean
function achDataSet(name, json)
    return write(safe_name(name) .. ".json", json, 2000000)
end

return {}
