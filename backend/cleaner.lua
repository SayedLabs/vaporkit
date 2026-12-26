-- Library Cleaner: small file storage only. No network, and nothing is ever deleted from here.
-- Uninstalling always goes through Steam's own Uninstall dialog (opened by the frontend).
local logger     = require("logger")
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")
-- JSON module loaded only when first needed (keeps the idle plugin as small as possible).
-- Millennium has shipped it under both names.
local json_mod
local function get_json()
    if json_mod == nil then
        local ok, m = pcall(require, "cjson")
        if not ok then ok, m = pcall(require, "json") end
        json_mod = ok and m or false
    end
    return json_mod or nil
end

local function data_dir()
    return fs.join(millennium.steam_path(), "millennium-library-cleaner")
end

local function read(path)
    local ok, v = pcall(utils.read_file, path)
    if ok and type(v) == "string" then return v end
    return ""
end

---@ffi
--- Saved settings as a JSON string ("" when none yet).
---@return string
function cleanerGetSettings()
    local json = get_json()
    local main = read(fs.join(data_dir(), "settings.json"))
    -- use the file only if it is valid JSON (a half-written file falls back to the last good copy)
    if main ~= "" and (not json or pcall(json.decode, main)) then return main end
    -- missing, emptied or damaged (e.g. Steam closed mid-save): use the last good copy
    local bak = read(fs.join(data_dir(), "settings.json.bak"))
    if bak ~= "" and (not json or pcall(json.decode, bak)) then return bak end
    if main == "" then return "" end
    -- damaged and no good copy: set the file aside and start clean, so settings can be saved again
    if json then
        local file = fs.join(data_dir(), "settings.json")
        local aside = fs.join(data_dir(), "settings.damaged-" .. tostring(math.floor(utils.time())) .. ".json")
        local okr, moved = pcall(fs.rename, file, aside)
        if okr and moved == true then
            logger:warn("Library Cleaner: settings.json was damaged and there was no good copy; it was set aside")
            return ""
        end
    end
    -- could not set it aside: hand back the damaged text so the panel knows not to save defaults over it
    return main
end

---@ffi
--- Only the low disk space setting (GB, 0 = off), read without loading any JSON code.
--- Used at Steam start so an idle plugin stays as small as possible.
---@return number
function cleanerAlertLevel()
    local function level(text)
        -- only trust a complete file (a cut-off one lets the caller try the .bak)
        if not text:match('^%s*{') or not text:match('}%s*$') then return nil end
        local v = text:match('"lowSpaceGB"%s*:%s*([^,}%s]*)')
        if v == nil then return nil end
        local n = v:match('^%d+$') and tonumber(v)
        if n == 10 or n == 25 or n == 50 or n == 100 then return n end
        return 0 -- present but 0 (off) or unknown: off, never fall back
    end
    -- a cut-off settings.json (Steam closed mid-save) falls back to the last good copy
    return level(read(fs.join(data_dir(), "settings.json"))) or level(read(fs.join(data_dir(), "settings.json.bak"))) or 0
end

---@ffi
--- Save the settings JSON string.
---@param data string
---@return boolean
function cleanerSetSettings(data)
    local json = get_json()
    data = tostring(data or "")
    if #data > 50000 then return false end
    pcall(fs.create_directories, data_dir())
    local dir = data_dir()
    local file, tmp, bak = fs.join(dir, "settings.json"), fs.join(dir, "settings.json.tmp"), fs.join(dir, "settings.json.bak")
    -- write a temp file first, keep the previous file as .bak, then swap, so a crash never leaves a broken file
    local ok, res = pcall(utils.write_file, tmp, data)
    if not ok or res == false or read(tmp) ~= data then return false end
    local remove = fs.remove or os.remove
    local rename = fs.rename or os.rename
    -- only a good current file becomes the new .bak (never replace a good copy with a damaged or missing one)
    local cur = read(file)
    if cur ~= "" and (not json or pcall(json.decode, cur)) then
        pcall(remove, bak)
        pcall(rename, file, bak)
    end
    local ok2, moved = pcall(rename, tmp, file)
    if ok2 and moved and read(file) == data then return true end
    -- rename not possible: write in place (the .bak still holds the previous settings)
    local ok3, res3 = pcall(utils.write_file, file, data)
    return ok3 and res3 ~= false and read(file) == data
end

return {}
