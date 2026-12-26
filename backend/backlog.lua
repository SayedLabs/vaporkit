-- Plain files under <Steam>/millennium-backlog-tracker/ (never Millennium's own config).
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")
local json_ok, json = pcall(require, "json")
local account    = require("account")

local M = {}

local function data_dir()
    local dir = fs.join(millennium.steam_path(), "millennium-backlog-tracker")
    fs.create_directories(dir)
    return dir
end

-- the backlog itself is one account's; the settings and the game lengths are for everyone on this PC
local function dir_of(name)
    if name == "backlog" then return account.dir(data_dir()) end
    return data_dir()
end

local NAMES = { settings = true, backlog = true, diag = true, hltb = true }

local UNREADABLE = "!unreadable"

--- "" only when the file is missing; UNREADABLE when it exists but can't be read (locked, no permission).
local function read(path)
    if not fs.exists(path) then return "" end
    local ok, raw = pcall(utils.read_file, path)
    if ok and type(raw) == "string" then return raw end
    return UNREADABLE
end

--- Write a file; true only when the write really happened (utils.write_file returns nil on error).
local function write(path, data)
    local ok, res = pcall(utils.write_file, path, data)
    if not ok then return false end
    if res == true then return true end
    -- some builds return nothing on success: trust the file only if it is really there with the right size
    local ok2, size = pcall(fs.file_size, path)
    return res == nil and ok2 and size == #data
end

---@ffi
--- Read one of the plugin's files: "settings", "backlog", "diag" or "hltb" (game lengths cache). "" when missing.
---@param name string
---@return string
function blRead(name)
    name = tostring(name)
    if not NAMES[name] then return "" end
    local dir = dir_of(name)
    if not dir then return UNREADABLE end
    local path = fs.join(dir, name .. ".json")
    local raw = read(path)
    -- a crash mid-save can leave only the temp copy, or a broken main file, behind
    local function good(r)
        if r == "" or r == UNREADABLE then return false end
        if not json_ok then return true end
        local ok = pcall(json.decode, r)
        return ok
    end
    if not good(raw) then
        local tmp = read(path .. ".tmp")
        if good(tmp) then return tmp end
    end
    return raw
end

---@ffi
--- Save one of the plugin's files. Writes to a temp file first so a crash can't leave half a file.
---@param name string
---@param json string
---@return boolean
function blWrite(name, json)
    name = tostring(name)
    json = tostring(json or "")
    if not NAMES[name] or #json > 4000000 then return false end
    local dir = dir_of(name)
    if not dir then return false end
    local path = fs.join(dir, name .. ".json")
    local tmp = path .. ".tmp"
    pcall(fs.remove, tmp) -- an old temp file must not make a failed write look successful
    if not write(tmp, json) then return false end
    -- rename replaces the old file in one step; the old file is never deleted first
    local ok, renamed = pcall(fs.rename, tmp, path)
    if ok and renamed == true then return true end
    -- rename failed: write the real file directly, keep the temp copy only if that fails too
    if write(path, json) then
        pcall(fs.remove, tmp)
        return true
    end
    return false
end

---@ffi
--- Save a dated backup copy of the backlog. Returns the file path ("" on failure).
---@param json string
---@return string
function blBackup(json)
    json = tostring(json or "")
    local home = dir_of("backlog")
    if not home or #json > 4000000 then return "" end
    local dir = fs.join(home, "backups")
    fs.create_directories(dir)
    local path = fs.join(dir, "backlog-" .. os.date("%Y-%m-%d_%H%M%S") .. ".json")
    return write(path, json) and path or ""
end

---@ffi
--- Copy the saved backlog file itself into backups/ (used when it could not be read into the plugin).
---@return string
function blBackupFile()
    local home = dir_of("backlog")
    if not home then return "" end
    local src = fs.join(home, "backlog.json")
    if not fs.exists(src) then return "" end
    local dir = fs.join(home, "backups")
    fs.create_directories(dir)
    local path = fs.join(dir, "backlog-" .. os.date("%Y-%m-%d_%H%M%S") .. "-copy.json")
    local ok, res = pcall(fs.copy, src, path)
    return (ok and res ~= false and fs.exists(path)) and path or ""
end

---@ffi
--- The look chosen in Steam Price History (so all Vaporkit features can match). "" when not installed.
---@return string
function blSharedLook()
    local raw = read(fs.join(millennium.steam_path(), "millennium-price-history", "settings.json"))
    if raw == UNREADABLE then return raw end
    -- that plugin writes the file in place: a half-written file means "try again later", not "gone"
    if json_ok and raw ~= "" and not pcall(json.decode, raw) then return UNREADABLE end
    return raw
end

return M
