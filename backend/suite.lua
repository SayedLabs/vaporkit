-- Vaporkit: which features are on, and what is left of the old separate plugins.
-- The suite's own file lives in <Steam>/millennium-sayedlabs-suite/settings.json.
-- Every feature keeps using the same data folder its old plugin used, so notes, backlog states,
-- playtime history and settings carry over with no copying at all.
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")

local function dir()
    local d = fs.join(millennium.steam_path(), "millennium-sayedlabs-suite")
    pcall(fs.create_directories, d)
    return d
end

local function read(p)
    local okE, exists = pcall(fs.exists, p)
    if okE and exists == false then return "" end
    local ok, v = pcall(utils.read_file, p)
    if ok and type(v) == "string" then return v end
    return nil
end

local json_mod
local function get_json()
    if json_mod == nil then
        local ok, m = pcall(require, "json")
        if not ok then ok, m = pcall(require, "cjson") end
        json_mod = ok and m or false
    end
    return json_mod or nil
end

-- a whole JSON object (checked with the JSON module when there is one)
local function complete(text)
    if type(text) ~= "string" or not text:match("^%s*{") or not text:match("}%s*$") then return false end
    local j = get_json()
    if not j then return true end
    local ok, v = pcall(j.decode, text)
    return ok and type(v) == "table"
end

---@ffi
--- The suite settings JSON ("" when the suite has never been set up; "ERR" when the file can't be read).
---@return string
function slGet()
    local p = fs.join(dir(), "settings.json")
    local v = read(p)
    if complete(v) then return v end
    -- cut short or damaged (Steam closed mid-save): the last good copy
    local b = read(p .. ".bak")
    if complete(b) then return b end
    if v == "" then return "" end
    return "ERR"
end

---@ffi
--- After several failed reads: a settings file that can be read but is damaged, with no good copy, is set aside so
--- Vaporkit can start again. A file that can't be read at all is left alone. True = set aside.
---@return boolean
function slAside()
    local p = fs.join(dir(), "settings.json")
    local v = read(p)
    if type(v) ~= "string" or v == "" or complete(v) or complete(read(p .. ".bak")) then return false end
    local ok, moved = pcall(fs.rename, p, fs.join(dir(), "settings.damaged-" .. tostring(os.time()) .. ".json"))
    return ok and moved ~= false and read(p) == ""
end

---@ffi
--- Save the suite settings JSON (temp file first, the previous good file kept as .bak).
---@param json string
---@return boolean
function slSet(json)
    json = tostring(json or "")
    if #json > 20000 or not complete(json) then return false end
    local p = fs.join(dir(), "settings.json")
    local tmp, bak = p .. ".tmp", p .. ".bak"
    pcall(fs.remove, tmp)
    pcall(utils.write_file, tmp, json)
    if read(tmp) ~= json then pcall(fs.remove, tmp) return false end
    if complete(read(p)) then
        pcall(fs.remove, bak)
        pcall(fs.copy, p, bak)
    end
    local ok, moved = pcall(fs.rename, tmp, p)
    if ok and moved ~= false and read(p) == json then return true end
    pcall(utils.write_file, p, json)
    pcall(fs.remove, tmp)
    return read(p) == json
end

-- feature key -> old plugin id, old file name, old data folder
-- The first nine are the old separate SayedLabs plugins: only those decide the first-run setup (frontend/suite/state.ts,
-- OURS), and only by "file" or "on". "data" is for the Data page alone: Vaporkit creates the same folders itself,
-- so a folder being there never means the old plugin was used.
local OLD = {
    price    = { "com.sayedlabs.steampricehistory", "steam-price-history", "millennium-price-history" },
    ratings  = { "com.sayedlabs.gameratings",       "game-ratings-hltb",   "millennium-game-ratings" },
    gift     = { "com.sayedlabs.steamgifthistory",  "steam-gift-history",  "millennium-gift-history" },
    ach      = { "com.sayedlabs.achievementhelper", "achievement-helper",  "millennium-achievement-helper" },
    play     = { "com.sayedlabs.playtimeinsights",  "playtime-insights",   "millennium-playtime-insights" },
    backlog  = { "com.sayedlabs.backlogtracker",    "backlog-tracker",     "millennium-backlog-tracker" },
    notes    = { "com.sayedlabs.quicknotes",        "quick-notes",         "millennium-quick-notes" },
    cleaner  = { "com.sayedlabs.librarycleaner",    "library-cleaner",     "millennium-library-cleaner" },
    loadmore = { "com.sayedlabs.libraryloadmore",   "library-load-more",   "" },
    -- not ours: the Easy SteamGrid plugin this feature replaces (its id is its folder name)
    grids    = { "steam-easygrid",                  "steam-easygrid",      "" },
    -- not ours: the older community plugin "Profile Presets" (its presets are offered for import)
    presets  = { "profile-presets",                 "profile-presets",     "" },
    -- not ours: the "Size on Disk" plugin this feature replaces (it stopped working with Steam's December 2026 client)
    disk     = { "size-on-disk",                    "size-on-disk",        "" },
    -- not ours: the "Player Count" plugin (playercount-badge) this feature replaces
    players  = { "playercount-badge",               "playercount-badge",   "" },
    -- not ours: the "Steam Librarian" plugin this feature replaces
    tweaks   = { "steam-librarian",                 "steam-librarian",     "" },
}

-- not ours, and nothing waits for them: plugins that show something a feature shows too (the feature's page says so)
local BESIDE = { "hltb-for-millennium" }

local function exists(p)
    local ok, v = pcall(fs.exists, p)
    return ok and v == true
end

---@ffi
--- For each plugin a feature replaces (the old SayedLabs ones, and five by other authors that only make their
--- feature wait while they are on): is it still turned on in Millennium, is its file still there, is its data there.
--- Returns JSON like {"notes":{"on":false,"file":true,"data":true}, ...}.
---@return string
function slOld()
    local root = millennium.steam_path()
    local plugins = fs.join(root, "millennium", "plugins")
    -- is_plugin_enabled is an internal Millennium call: trust it only if it says this suite is on.
    -- Otherwise an old plugin whose file is still there counts as on (better to wait than to show things twice).
    local okS, selfOn = pcall(millennium.is_plugin_enabled, "com.sayedlabs.suite")
    local trusted = okS and selfOn == true
    local parts = {}
    for key, o in pairs(OLD) do
        local file = exists(fs.join(plugins, o[2] .. ".star")) or exists(fs.join(plugins, o[2]))
        local on = file
        if trusted then
            local okE, v = pcall(millennium.is_plugin_enabled, o[1])
            on = okE and v == true or (not okE and file)
        end
        local data = o[3] ~= "" and exists(fs.join(root, o[3]))
        parts[#parts + 1] = string.format('"%s":{"on":%s,"file":%s,"data":%s}', key, tostring(on), tostring(file), tostring(data))
    end
    local beside = {}
    if trusted then
        for _, id in ipairs(BESIDE) do
            local okE, v = pcall(millennium.is_plugin_enabled, id)
            if okE and v == true then beside[#beside + 1] = '"' .. id .. '"' end
        end
    end
    parts[#parts + 1] = '"_beside":[' .. table.concat(beside, ",") .. "]"
    parts[#parts + 1] = '"_trusted":' .. tostring(trusted)
    return "{" .. table.concat(parts, ",") .. "}"
end

---@ffi
--- Size in bytes and file count of each feature's data folder (for the Data page). JSON object.
---@return string
function slDataInfo()
    local root = millennium.steam_path()
    local parts = {}
    -- Profile Presets keeps its own folder (the older plugin's presets are imported, never moved)
    local folders = { "millennium-sayedlabs-suite", "millennium-steamgrid", "millennium-profile-presets" }
    for _, o in pairs(OLD) do if o[3] ~= "" then folders[#folders + 1] = o[3] end end
    for _, name in ipairs(folders) do
        local p = fs.join(root, name)
        local size, count = 0, 0
        if exists(p) then
            local ok, list = pcall(fs.list_recursive, p)
            if ok and type(list) == "table" then
                for _, e in ipairs(list) do
                    if e.is_file then
                        count = count + 1
                        local n = tonumber(e.size)
                        if not n or n == 0 then
                            local okS, fsz = pcall(fs.file_size, e.path)
                            n = okS and tonumber(fsz) or 0
                        end
                        size = size + n
                    end
                end
            end
            parts[#parts + 1] = string.format('"%s":{"size":%d,"files":%d}', name, size, count)
        end
    end
    return "{" .. table.concat(parts, ",") .. "}"
end

return {}
