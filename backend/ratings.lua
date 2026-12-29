-- Network, cache and settings storage for Game Ratings & HLTB.
-- Plain files under <Steam>/millennium-game-ratings/ (never Millennium's config).
local logger     = require("logger")
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")
local http       = require("http")

local M = {}

local ALLOWED_HOSTS = {
    "^https://api%.augmentedsteam%.com/",
    "^https://store%.steampowered%.com/api/appdetails",
    "^https://api%.steampowered%.com/IStoreBrowseService/GetItems/v1/%?input_json=",
    -- Game Facts
    "^https://store%.steampowered%.com/appreviewhistogram/%d+%?l=english$",
    "^https://www%.protondb%.com/api/v1/reports/summaries/%d+%.json$",
    "^https://store%.steampowered%.com/events/ajaxgetadjacentpartnerevents/%?",
}

local function data_dir()
    local dir = fs.join(millennium.steam_path(), "millennium-game-ratings")
    fs.create_directories(dir)
    return dir
end

local function cache_dir()
    local dir = fs.join(data_dir(), "cache")
    fs.create_directories(dir)
    return dir
end

local PRUNE_AGE = 30 * 24 * 3600

-- once per Steam session: delete cache files nobody read for PRUNE_AGE (pages opened once are never read again)
local swept = false
local function sweep()
    if swept then return end
    swept = true
    local dir = cache_dir()
    local ok, list = pcall(fs.list, dir)
    if not ok or type(list) ~= "table" then return end
    local now = utils.time()
    for _, e in ipairs(list) do
        local name = tostring(e.name or "")
        if e.is_file ~= false and name:match("%.json$") then
            local p = e.path or fs.join(dir, name)
            local okT, t = pcall(fs.last_write_time, p)
            t = okT and tonumber(t)
            -- only when the file time is plain seconds like utils.time(); otherwise leave everything alone
            if not t or t > now + 86400 or t < 946684800 then return end
            if now - t > PRUNE_AGE then pcall(fs.remove, p) end
        end
    end
end

local function safe_name(name)
    return (tostring(name):gsub("[^%w_%-]", "_"))
end

local function allowed(url)
    for _, p in ipairs(ALLOWED_HOSTS) do
        if url:match(p) then return true end
    end
    return false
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
--- GET a public JSON API (Augmented Steam / Steam store). Returns {status, body, error}.
---@param url string
---@return table
function ratingsFetch(url)
    url = tostring(url)
    if not allowed(url) then return { status = 0, body = "", error = "blocked url" } end
    local ok, res, err = pcall(http.request, url, {
        method = "GET",
        headers = { ["Accept"] = "application/json", ["Accept-Encoding"] = "identity" },
        -- Game Facts is extra information: never hold the shared backend up for it
        timeout = (url:match("appreviewhistogram") or url:match("protondb") or url:match("partnerevents")) and 5 or 12,
        follow_redirects = true,
        user_agent = "Vaporkit-Millennium/1.4",
    })
    if not ok then return { status = 0, body = "", error = tostring(res) } end
    if not res then return { status = 0, body = "", error = tostring(err) } end
    return { status = res.status or 0, body = sanitize_utf8(res.body or ""), error = "" }
end

---@ffi
--- Read a cached JSON string ("" when missing or older than max_age seconds).
---@param name string
---@param max_age number
---@return string
function ratingsCacheGet(name, max_age)
    local path = fs.join(cache_dir(), safe_name(name) .. ".json")
    if not fs.exists(path) then return "" end
    local ok, raw = pcall(utils.read_file, path)
    if not ok or type(raw) ~= "string" then return "" end
    local saved, rest = raw:match("^(%d+)%.?%d*\n(.*)$")
    if not saved then return "" end
    local age = (tonumber(utils.time()) or 0) - (tonumber(saved) or 0)
    if age > (tonumber(max_age) or 0) then
        -- long past any caller's age: delete it so the cache folder doesn't grow forever
        if age > math.max(tonumber(max_age) or 0, PRUNE_AGE) then pcall(fs.remove, path) end
        return ""
    end
    return rest
end

---@ffi
--- Store a JSON string in the cache.
---@param name string
---@param json string
---@return boolean
function ratingsCacheSet(name, json)
    json = tostring(json or "")
    if #json > 200000 then return false end
    sweep()
    utils.write_file(fs.join(cache_dir(), safe_name(name) .. ".json"), string.format("%d", math.floor(tonumber(utils.time()) or 0)) .. "\n" .. json)
    return true
end

local json_mod
local function valid_json(text)
    if type(text) ~= "string" or not text:match("^%s*{") or not text:match("}%s*$") then return false end
    if json_mod == nil then
        local ok, m = pcall(require, "json")
        if not ok then ok, m = pcall(require, "cjson") end
        json_mod = ok and m or false
    end
    if not json_mod then return true end
    local ok, v = pcall(json_mod.decode, text)
    return ok and type(v) == "table"
end

---@ffi
--- Return the saved settings JSON string ("" when none).
---@return string
function getRatingsSettings()
    local path = fs.join(data_dir(), "settings.json")
    local okE, there = pcall(fs.exists, path)
    if okE and there == false then return "" end
    local ok, v = pcall(utils.read_file, path)
    if ok and valid_json(v) then return v end
    if ok and type(v) == "string" and v:match("^%s*$") then
        -- empty main file (cut off mid-save): the last good copy, else nothing saved
        local okE2, b2 = pcall(utils.read_file, path .. ".bak")
        if okE2 and valid_json(b2) then return b2 end
        return ""
    end
    -- cut short (Steam closed mid-save): the last good copy
    local okB, b = pcall(utils.read_file, path .. ".bak")
    if okB and valid_json(b) then return b end
    return "ERR" -- there but unreadable or cut short: the settings page must not save defaults over it
end

---@ffi
--- Save the settings JSON string.
---@param json string
---@return boolean
function setRatingsSettings(json)
    json = tostring(json or "")
    if #json > 20000 or not json:match("^%s*{") or not json:match("}%s*$") then return false end
    local path = fs.join(data_dir(), "settings.json")
    local tmp, bak = path .. ".tmp", path .. ".bak"
    -- temp file first, the previous good file kept as .bak, then swapped in (a cut-off save can't lock the settings)
    pcall(fs.remove, tmp)
    pcall(utils.write_file, tmp, json)
    local okT, back = pcall(utils.read_file, tmp)
    if not okT or back ~= json then pcall(fs.remove, tmp) return false end
    local okC, cur = pcall(utils.read_file, path)
    if okC and valid_json(cur) then
        pcall(fs.remove, bak)
        pcall(fs.copy, path, bak)
    end
    pcall(fs.rename, tmp, path)
    local okV, now = pcall(utils.read_file, path)
    if okV and now == json then pcall(fs.remove, tmp) return true end
    -- rename failed (file held open): write in place
    pcall(utils.write_file, path, json)
    pcall(fs.remove, tmp)
    local okB, again = pcall(utils.read_file, path)
    return okB and again == json
end

---@ffi
--- Delete every cached rating.
---@return boolean
function clearRatingsCache()
    local dir = cache_dir()
    pcall(fs.remove_all, dir)
    -- a file held open stays: only say "cleared" when nothing is left
    if not fs.exists(dir) then return true end
    local ok, list = pcall(fs.list, dir)
    return ok and type(list) == "table" and #list == 0
end

return M
