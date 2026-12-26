-- Library Tweaks: which programs of non-Steam games are gone from the disk (only looks, never changes anything),
-- and saving a Community picture to the Downloads folder.
local fs = require("fs")
local http = require("http")
local millennium = require("millennium")
local utils = require("utils")
local json_ok, json = pcall(require, "json")
if not json_ok then json_ok, json = pcall(require, "cjson") end

---@ffi
--- Which of these files do not exist. Returns a JSON array of their positions (from 0), or "" when it can't tell.
---@param paths string
---@return string
function twMissing(paths)
    paths = tostring(paths or "")
    if not json_ok or #paths > 400000 then return "" end
    local ok, list = pcall(json.decode, paths)
    if not ok or type(list) ~= "table" then return "" end
    local out = {}
    for i, p in ipairs(list) do
        -- (fs.exists says "no" to every path with letters beyond English: those are never reported)
        if type(p) == "string" and not p:find("[\128-\255]") and (p:match("^%a:[\\/]") or p:match("^/")) then
            local okE, there = pcall(fs.exists, p)
            -- a check that failed says nothing: only a clear "no" counts
            if okE and there == false then out[#out + 1] = tostring(i - 1) end
        end
    end
    return "[" .. table.concat(out, ",") .. "]"
end

local MAX_PICTURE = 60 * 1024 * 1024

-- only Steam's own servers for Community pictures; the parts after it are plain letters and digits
local function picture_name(url)
    if #url > 300 then return nil end
    local a, b = url:match("^https://images%.steamusercontent%.com/ugc/(%d+)/(%x+)/?$")
    if not a then a, b = url:match("^https://steamuserimages%-a%.akamaihd%.net/ugc/(%d+)/(%x+)/?$") end
    return a and ("steam-" .. a) or nil
end

local function there(p)
    local ok, v = pcall(fs.exists, p)
    return ok and v == true
end

-- the Downloads folder, or a folder of our own under Steam when it can't be found (moved, or a name we can't read)
local function picture_dir()
    local home = utils.getenv("USERPROFILE")
    if home and home ~= "" and not home:find("[\128-\255]") then
        local d = fs.join(home, "Downloads")
        if there(d) then return d, "Downloads" end
    end
    local d = fs.join(millennium.steam_path(), "millennium-library-tweaks")
    pcall(fs.create_directories, d)
    return d, "Steam\\millennium-library-tweaks"
end

local function picture_type(p)
    local f = io.open(p, "rb")
    if not f then return nil end
    local h = f:read(12) or ""
    f:close()
    if h:sub(1, 8) == "\137PNG\r\n\26\n" then return "png" end
    if h:sub(1, 3) == "\255\216\255" then return "jpg" end
    if h:sub(1, 4) == "RIFF" and h:sub(9, 12) == "WEBP" then return "webp" end
    if h:sub(1, 3) == "GIF" then return "gif" end
    return nil
end

-- the page's own limit is in the client (bridge.ts); this one holds for a script that comes here directly
local fetched = {}
local function too_many()
    local now = os.time()
    while fetched[1] and now - fetched[1] > 300 do table.remove(fetched, 1) end
    if #fetched >= 20 then return true end
    fetched[#fetched + 1] = now
    return false
end

-- Only Vaporkit's own window may save pictures (it checks the switch first). It hands over a random key when Steam
-- starts, before any web page is open; the first key stays, so a script on a page can't bring its own.
local page_key
---@ffi
--- The key of Vaporkit's own window.
---@param key string
---@return string
function twPictureKey(key)
    key = tostring(key or "")
    if not page_key and #key >= 32 then page_key = key end
    return "ok"
end

---@ffi
--- Save a Community picture. Returns JSON {saved} (without the full path: a web page asks) or {error}. A picture that is already there is not fetched again.
---@param url string
---@param key string
---@return string
function twSavePicture(url, key)
    if not page_key or tostring(key or "") ~= page_key then return '{"error":"blocked"}' end
    url = tostring(url or "")
    local name = picture_name(url)
    if not name or not json_ok then return '{"error":"blocked"}' end
    local dir, shown = picture_dir()
    for _, ext in ipairs({ "jpg", "png", "webp", "gif" }) do
        local p = fs.join(dir, name .. "." .. ext)
        if there(p) then return json.encode({ saved = shown .. "\\" .. name .. "." .. ext }) end
    end
    if too_many() then return '{"error":"not now"}' end
    local tmp = fs.join(dir, name .. ".part")
    local ok, res = pcall(http.download, url, tmp, { timeout = 20 })
    local okS, size = pcall(fs.file_size, tmp)
    size = okS and tonumber(size) or 0
    local ext = ok and res and res.status == 200 and size > 0 and size <= MAX_PICTURE and picture_type(tmp) or nil
    if ext then
        local p = fs.join(dir, name .. "." .. ext)
        pcall(fs.rename, tmp, p)
        if there(p) then return json.encode({ saved = shown .. "\\" .. name .. "." .. ext }) end
    end
    pcall(fs.remove, tmp)
    return '{"error":"failed"}'
end

return {}
