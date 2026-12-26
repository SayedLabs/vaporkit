-- Storage + background fetching for Steam Gift History.
-- Gift data is kept in plain files under <Steam>/millennium-gift-history/
-- (NOT in Millennium's config, which is loaded by Millennium's own UI and
-- must stay small).
local logger     = require("logger")
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")
local http       = require("http")
local account    = require("account")
-- Millennium registers lua-cjson as "json"
local ok_json, cjson = pcall(require, "json")
if not ok_json then cjson = { encode = function() return "null" end } end

local SOURCES = { "licenses", "history", "inventoryhistory", "gifthistory", "notifications", "manual", "notes" }

local function is_source(name)
    for _, s in ipairs(SOURCES) do
        if s == name then return true end
    end
    return false
end

local function data_dir()
    local dir = fs.join(millennium.steam_path(), "millennium-gift-history")
    pcall(fs.create_directories, dir)
    return dir
end

-- the gifts and what was typed about them are one account's (nil while no account is known)
local function own_dir()
    return account.dir(data_dir())
end

local function data_file(name)
    return fs.join(own_dir(), name)
end

-- raw copies of account pages kept for troubleshooting, of every account
local function drop_debug(root)
    for _, d in ipairs(account.every(root)) do pcall(fs.remove_all, fs.join(d, "debug")) end
end

local function exists(p)
    local ok, v = pcall(fs.exists, p)
    return ok and v == true
end

local function holds(p, text)
    local ok, back = pcall(utils.read_file, p)
    return ok and back == text
end

-- temp file first, then swap, so Steam closing mid-save never leaves half a file
local function write_safe(p, text)
    local tmp = p .. ".tmp"
    pcall(fs.remove, tmp)
    local okw = pcall(utils.write_file, tmp, text)
    if not okw or not holds(tmp, text) then
        pcall(fs.remove, tmp)
        return false
    end
    -- fs.rename answers true when it worked and nil (no error) when it did not: only trust true, and read the file back
    local okr, moved = pcall(fs.rename, tmp, p)
    if okr and moved == true and holds(p, text) then return true end
    -- some systems won't rename over a file: keep the old one aside until the new one is in place
    local old = p .. ".old"
    if exists(p) then
        pcall(fs.remove, old)
        pcall(fs.rename, p, old)
    end
    okr, moved = pcall(fs.rename, tmp, p)
    if okr and moved == true and holds(p, text) then
        pcall(fs.remove, old)
        return true
    end
    -- still no luck: write in place, but only when the previous file is safely aside (or there was none)
    if not exists(p) then
        pcall(utils.write_file, p, text)
        if holds(p, text) then
            pcall(fs.remove, old)
            pcall(fs.remove, tmp)
            return true
        end
        -- put the previous file back
        if exists(old) then
            pcall(fs.remove, p)
            pcall(fs.rename, old, p)
        end
    end
    pcall(fs.remove, tmp)
    return false
end

--- Remove data that older versions stored in Millennium's config.
local function cleanup_old_config()
    local keys = { "updated_at", "scan_started", "scan_lang" }
    for _, s in ipairs(SOURCES) do table.insert(keys, "src_" .. s) end
    for _, k in ipairs(keys) do
        local ok, v = pcall(millennium.config.get, k)
        if ok and v ~= nil then pcall(millennium.config.delete, k) end
    end
    -- only when the folder already exists (never create it for someone who doesn't use Gift History)
    local dir = fs.join(millennium.steam_path(), "millennium-gift-history")
    local okx, there = pcall(fs.exists, dir)
    if not (okx and there) then return end
    -- older versions kept a raw copy of the purchase history page: it is never saved any more
    pcall(fs.remove, fs.join(dir, "debug", "history.html"))
    -- troubleshooting copies are only kept while "Save troubleshooting files" is on
    local okf, v = pcall(utils.read_file, fs.join(dir, "debug_on.txt"))
    if not (okf and type(v) == "string" and v:match("^1")) then drop_debug(dir) end
end

-- "Save troubleshooting files" (off unless the user turns it on): a small marker file in the data folder
local function debug_flag() return fs.join(data_dir(), "debug_on.txt") end
local function debug_on()
    local ok, v = pcall(utils.read_file, debug_flag())
    return ok and type(v) == "string" and v:match("^1") ~= nil
end

---@ffi
--- Save the parsed rows of one Steam page (JSON array string).
---@param source string
---@param json string
---@return boolean
function saveGiftSource(source, json)
    if type(json) == "table" then json = cjson.encode(json) end
    json = tostring(json)
    if not is_source(source) then
        logger:error("saveGiftSource: unknown source " .. tostring(source))
        return false
    end
    if not own_dir() then return false end
    if not write_safe(data_file(source .. ".json"), json) then
        logger:error("saveGiftSource: could not save " .. source)
        return false
    end
    -- the time of the last scan (typing a name or a note is not one)
    if source ~= "manual" and source ~= "notes" then write_safe(data_file("updated_at.txt"), tostring(utils.time())) end
    logger:info("Saved gift source " .. source .. " (" .. #json .. " bytes)")
    return true
end

---@ffi
--- Return every stored source as one JSON object string.
---@return string
function getGiftSources()
    if not own_dir() then return "" end
    local parts = {}
    for _, s in ipairs(SOURCES) do
        local file = data_file(s .. ".json")
        -- a save cut off between its two renames leaves only the .old copy: bring it back
        if not exists(file) and exists(file .. ".old") then pcall(fs.rename, file .. ".old", file) end
        local okv, v = pcall(utils.read_file, file)
        if not okv then v = nil end
        -- what the user typed: a file that is there but can't be read is told apart, so it is never saved over
        local typed = s == "manual" or s == "notes"
        local lost = typed and "\"!unreadable\"" or "null"
        if v == "" then
            -- an empty file holds nothing to protect; an empty answer about a file with something in it is a failed read
            local okz, size = pcall(fs.file_size, file)
            v = okz and size == 0 and "null" or nil
        end
        if type(v) ~= "string" then v = exists(file) and lost or "null" end
        -- one damaged file must not make the whole reply invalid JSON
        if v ~= "null" and ok_json and cjson.decode and not pcall(cjson.decode, v) then
            logger:error("getGiftSources: " .. s .. ".json is not valid JSON, ignored")
            v = lost
        end
        table.insert(parts, string.format("%q:%s", s, v))
    end
    local oku, raw = pcall(utils.read_file, data_file("updated_at.txt"))
    local updated = tonumber(oku and type(raw) == "string" and raw or "") or 0
    table.insert(parts, string.format("\"updated_at\":%d", math.floor(updated)))
    return "{" .. table.concat(parts, ",") .. "}"
end

---@ffi
--- Delete all stored gift data.
---@return boolean
function clearGiftSources()
    if not own_dir() then return false end
    -- What the user typed is kept: sender names ("manual") and notes on gifts ("notes").
    for _, s in ipairs(SOURCES) do
        if s ~= "manual" and s ~= "notes" then
            for _, ext in ipairs({ ".json", ".json.old", ".json.tmp" }) do
                pcall(fs.remove, data_file(s .. ext))
            end
        end
    end
    pcall(fs.remove, data_file("updated_at.txt"))
    -- raw copies of the account pages kept for troubleshooting are stored data too
    pcall(fs.remove_all, fs.join(own_dir(), "debug"))
    return true
end

---@ffi
--- Is "Save troubleshooting files" on?
---@return boolean
function getGiftDebug()
    return debug_on()
end

---@ffi
--- Turn "Save troubleshooting files" on or off. Turning it off also deletes the files saved so far.
---@param on boolean
---@return boolean
function setGiftDebug(on)
    if on == true then
        return write_safe(debug_flag(), "1")
    end
    for _, sfx in ipairs({ "", ".tmp", ".old" }) do pcall(fs.remove, debug_flag() .. sfx) end
    drop_debug(data_dir())
    return not debug_on()
end

---@ffi
--- Save a raw copy of a Steam page so parsing problems can be fixed, only while "Save troubleshooting files"
--- is on (returns "" otherwise). The purchase history page is never saved.
--- Written to <Steam>/millennium-gift-history/debug/<name>.html
---@param name string
---@param html string
---@return string
function saveGiftDebug(name, html)
    html = tostring(html)
    local safe = tostring(name):gsub("[^%w_%-]", "_")
    if safe == "history" or not debug_on() then return "" end
    if not own_dir() then return "" end
    local dir = fs.join(own_dir(), "debug")
    pcall(fs.create_directories, dir)
    local path = fs.join(dir, safe .. ".html")
    if not pcall(utils.write_file, path, html) then return "" end
    return path
end

--- Replace invalid UTF-8 bytes with "?" so the response can always be sent
--- back to the frontend as JSON (an invalid byte would drop the reply).
local function sanitize_utf8(str)
    if type(str) ~= "string" then return "" end
    local out, n, i, len = {}, 0, 1, #str
    local byte = string.byte
    local start = 1
    while i <= len do
        local c = byte(str, i)
        local need = 0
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
--- Fetch a Steam page in the background. Returns {status, body, error}.
---@param url string
---@param cookie string
---@param method string
---@param body string
---@param user_agent string
---@return table
function fetchSteam(url, cookie, method, body, user_agent)
    url = tostring(url)
    if not (url:match("^https://store%.steampowered%.com/") or url:match("^https://steamcommunity%.com/") or url:match("^https://api%.steampowered%.com/")) then
        return { status = 0, body = "", error = "blocked url" }
    end
    local headers = {
        ["Cookie"] = tostring(cookie or ""),
        ["Accept-Language"] = "en-US,en;q=0.9",
        ["Accept-Encoding"] = "identity",
        ["X-Requested-With"] = "XMLHttpRequest",
    }
    local opts = {
        method = (method == "POST") and "POST" or "GET",
        headers = headers,
        timeout = 25,
        follow_redirects = true,
        user_agent = (type(user_agent) == "string" and user_agent ~= "") and user_agent or "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Valve Steam Client",
    }
    if opts.method == "POST" then
        headers["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8"
        opts.data = tostring(body or "")
    end
    local ok, res, err = pcall(http.request, url, opts)
    if not ok then
        return { status = 0, body = "", error = tostring(res) }
    end
    if not res then
        logger:error("fetchSteam failed: " .. tostring(err))
        return { status = 0, body = "", error = tostring(err) }
    end
    return { status = res.status or 0, body = sanitize_utf8(res.body or ""), error = "" }
end

return { cleanup_old_config = cleanup_old_config }
