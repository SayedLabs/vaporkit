-- Network + small file storage for Steam Price History.
-- Everything is kept in plain files under <Steam>/millennium-price-history/
-- (never in Millennium's config, which Millennium's own UI loads).
local logger     = require("logger")
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")
local http       = require("http")

local M = {}

local ALLOWED_HOSTS = {
    "^https://api%.isthereanydeal%.com/",
    "^https://api%.augmentedsteam%.com/",
    "^https://api%.steampowered%.com/",
    "^https://store%.steampowered%.com/api/",
    -- exchange rates for the region price compare
    "^https://open%.er%-api%.com/v6/latest/",
    "^https://cdn%.jsdelivr%.net/npm/@fawazahmed0/currency%-api@latest/",
}

local function data_dir()
    local dir = fs.join(millennium.steam_path(), "millennium-price-history")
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
    local now = tonumber(utils.time()) or 0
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

local function read_key()
    local ok, v = pcall(utils.read_file, fs.join(data_dir(), "itad_key.txt"))
    if ok and type(v) == "string" then return utils.trim(v) end
    return ""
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

local function do_request(url, method, body)
    local opts = {
        method = (method == "POST") and "POST" or "GET",
        headers = { ["Accept"] = "application/json", ["Accept-Encoding"] = "identity" },
        timeout = 12,
        follow_redirects = true,
        user_agent = "Vaporkit-Millennium/1.4",
    }
    if opts.method == "POST" then
        opts.headers["Content-Type"] = "application/json"
        opts.data = tostring(body or "")
    end
    local ok, res, err = pcall(http.request, url, opts)
    if not ok then return { status = 0, body = "", error = tostring(res) } end
    if not res then return { status = 0, body = "", error = tostring(err) } end
    local retry = 0
    if res.headers then
        retry = tonumber(res.headers["Retry-After"] or res.headers["retry-after"] or "") or 0
    end
    return { status = res.status or 0, body = sanitize_utf8(res.body or ""), error = "", retry_after = retry }
end

---@ffi
--- GET/POST a public JSON API (Steam / Augmented Steam). Returns {status, body, error}.
---@param url string
---@param method string
---@param body string
---@return table
function priceFetch(url, method, body)
    url = tostring(url)
    if not allowed(url) or url:match("^https://api%.isthereanydeal%.com/") then
        return { status = 0, body = "", error = "blocked url" }
    end
    return do_request(url, method, body)
end

---@ffi
--- Call the IsThereAnyDeal API with the saved key. path like "/games/lookup/v1", query without "?".
---@param path string
---@param query string
---@param method string
---@param body string
---@return table
function itadFetch(path, query, method, body)
    local key = read_key()
    if key == "" then return { status = 0, body = "", error = "no key" } end
    path = tostring(path)
    if not path:match("^/[%w/_%-]+$") then return { status = 0, body = "", error = "bad path" } end
    local url = "https://api.isthereanydeal.com" .. path .. "?key=" .. utils.url_encode(key)
    if query and query ~= "" then url = url .. "&" .. tostring(query) end
    return do_request(url, method, body)
end

---@ffi
--- Whether an IsThereAnyDeal key is saved (the key itself never leaves the backend).
---@return boolean
function hasItadKey()
    return read_key() ~= ""
end

---@ffi
--- Save (or clear, with "") the IsThereAnyDeal API key.
---@param key string
---@return boolean
function setItadKey(key)
    key = utils.trim(tostring(key or ""))
    local path = fs.join(data_dir(), "itad_key.txt")
    if key == "" then
        pcall(fs.remove, path)
    else
        pcall(utils.write_file, path, key)
    end
    M.clear_cache()
    -- true only when the key file really holds what was asked for (a held-open file or a full disk fails quietly)
    return read_key() == key
end

---@ffi
--- Read a cached JSON string (or "" when missing / older than max_age seconds).
---@param name string
---@param max_age number
---@return string
function cacheGet(name, max_age)
    local path = fs.join(cache_dir(), safe_name(name) .. ".json")
    if not fs.exists(path) then return "" end
    local ok, raw = pcall(utils.read_file, path)
    if not ok or type(raw) ~= "string" then return "" end
    -- whole seconds; files written with a decimal part ("1797825512.48") are still read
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
function cacheSet(name, json)
    json = tostring(json or "")
    if #json > 2000000 then return false end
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
function getPriceSettings()
    local path = fs.join(data_dir(), "settings.json")
    local okE, there = pcall(fs.exists, path)
    if okE and there == false then return "" end
    local ok, v = pcall(utils.read_file, path)
    if ok and type(v) == "string" and v:match("^%s*$") then
        -- empty file (a save cut off mid-write): the last good copy if there is one, else nothing saved
        local okE2, b = pcall(utils.read_file, path .. ".bak")
        if okE2 and valid_json(b) then return b end
        return ""
    end
    if ok and valid_json(v) then return v end
    -- cut short (Steam closed mid-save): the last good copy
    local okB, b = pcall(utils.read_file, path .. ".bak")
    if okB and valid_json(b) then return b end
    -- there but unreadable: "ERR", never "" (the window must not save defaults over it)
    return "ERR"
end

---@ffi
--- Save the settings JSON string.
---@param json string
---@return boolean
function setPriceSettings(json)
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

local function store_dir()
    local dir = fs.join(data_dir(), "data")
    fs.create_directories(dir)
    return dir
end

---@ffi
--- Read a saved data file (library snapshot, wishlist state, spending...). "" when missing.
---@param name string
---@return string
function dataGet(name)
    local path = fs.join(store_dir(), safe_name(name) .. ".json")
    if not fs.exists(path) then return "" end
    local ok, raw = pcall(utils.read_file, path)
    if ok and type(raw) == "string" then return raw end
    return ""
end

---@ffi
--- Save a data file (kept when the price cache is cleared).
---@param name string
---@param json string
---@return boolean
function dataSet(name, json)
    json = tostring(json or "")
    if #json > 4000000 then return false end
    if json:match("^%s*{") then return dataWrite(name, json) end
    local path = fs.join(store_dir(), safe_name(name) .. ".json")
    pcall(utils.write_file, path, json)
    local ok, now = pcall(utils.read_file, path)
    return ok and now == json
end

---@ffi
--- Read a JSON-object data file, telling "missing" ("") apart from "there but unreadable" ("ERR").
--- A cut-short file falls back to its .bak copy (written by dataWrite).
---@param name string
---@return string
function dataRead(name)
    local path = fs.join(store_dir(), safe_name(name) .. ".json")
    local okE, there = pcall(fs.exists, path)
    if okE and there == false then return "" end
    local ok, v = pcall(utils.read_file, path)
    if ok and type(v) == "string" and v:match("^%s*$") then
        local okE2, b = pcall(utils.read_file, path .. ".bak")
        if okE2 and valid_json(b) then return b end
        return ""
    end
    if ok and valid_json(v) then return v end
    local okB, b = pcall(utils.read_file, path .. ".bak")
    if okB and valid_json(b) then return b end
    return "ERR"
end

---@ffi
--- Save a JSON-object data file safely (temp file, previous good copy kept as .bak, then swapped in).
--- true only when the new content is really on disk.
---@param name string
---@param json string
---@return boolean
function dataWrite(name, json)
    json = tostring(json or "")
    if #json > 4000000 or not json:match("^%s*{") or not json:match("}%s*$") then return false end
    local path = fs.join(store_dir(), safe_name(name) .. ".json")
    local tmp, bak = path .. ".tmp", path .. ".bak"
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
    pcall(utils.write_file, path, json)
    pcall(fs.remove, tmp)
    local okB, again = pcall(utils.read_file, path)
    return okB and again == json
end

---@ffi
--- 64-bit SteamID of the account signed in to Steam (from config/loginusers.vdf) as "id:<digits>", "" if unknown.
--- (The prefix keeps it text: Millennium turns a bare number into a JS number, which rounds 17-digit ids.)
---@return string
function getSteamId()
    local ok, raw = pcall(utils.read_file, fs.join(millennium.steam_path(), "config", "loginusers.vdf"))
    if not ok or type(raw) ~= "string" then return "" end
    local first = ""
    for id, body in raw:gmatch('"(7656119%d+)"%s*(%b{})') do
        if first == "" then first = id end
        if body:match('"[Mm]ost[Rr]ecent"%s*"1"') then return "id:" .. id end
    end
    return first ~= "" and ("id:" .. first) or ""
end

---@return boolean
function M.clear_cache()
    local dir = cache_dir()
    pcall(fs.remove_all, dir)
    -- a file held open stays: only say "cleared" when nothing is left
    if not fs.exists(dir) then return true end
    local ok, list = pcall(fs.list, dir)
    return ok and type(list) == "table" and #list == 0
end

---@ffi
--- Delete every cached price.
---@return boolean
function clearPriceCache()
    local done = M.clear_cache()
    logger:info(done and "Steam Price History cache cleared" or "Steam Price History cache could not be cleared")
    return done
end

return M
