-- SteamGrid Artwork: talks to SteamGridDB with your own API key, downloads the picture you pick,
-- and keeps a copy of the artwork it replaces so every change can be undone.
-- Files live in <Steam>/millennium-steamgrid/ (settings.json, history.json, key.txt, backups/).
-- Nothing here runs until the Steam window asks for it.
local logger     = require("logger")
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")
local http       = require("http")

local API = "https://www.steamgriddb.com/api/v2/"

local function data_dir()
    local d = fs.join(millennium.steam_path(), "millennium-steamgrid")
    pcall(fs.create_directories, d)
    return d
end

local function backup_dir()
    local d = fs.join(data_dir(), "backups")
    pcall(fs.create_directories, d)
    return d
end

local function exists(p)
    local ok, v = pcall(fs.exists, p)
    return ok and v == true
end

local ERR = "\1ERR"

local function read_path(p)
    if not exists(p) then return "" end
    local ok, v = pcall(utils.read_file, p)
    if ok and type(v) == "string" then return v end
    return ERR
end

-- looks like a whole JSON file: starts with { or [ and ends with } or ] (a cut-off write doesn't)
local function whole(v)
    return type(v) == "string" and v:match("^%s*[{%[]") ~= nil and v:sub(-64):match("[}%]]%s*$") ~= nil
end

local function read_bin(p)
    local f = io.open(p, "rb")
    if not f then return nil end
    local data = f:read("*a")
    f:close()
    return data
end

-- a file's size in bytes, or nil when it can't be told
local function size_of(p)
    local ok, v = pcall(fs.file_size, p)
    if ok and tonumber(v) then return tonumber(v) end
    local f = io.open(p, "rb")
    if not f then return nil end
    local n = f:seek("end")
    f:close()
    return tonumber(n)
end

-- a copy counts only when it is all there (a copy cut off by a full disk is as long as it got)
local function same_size(a, b)
    local sa, sb = size_of(a), size_of(b)
    return sa ~= nil and sa == sb
end

-- temp file first, read back, then swapped in (a cut-off write never replaces a good file)
local function write_path(p, text, limit, nobak)
    text = tostring(text or "")
    if #text > limit then return false end
    local tmp = p .. ".tmp"
    pcall(fs.remove, tmp)
    pcall(utils.write_file, tmp, text)
    local okB, back = pcall(utils.read_file, tmp)
    if not okB or back ~= text then pcall(fs.remove, tmp) return false end
    -- the old file becomes the .bak only if it looks whole (an empty or cut-off file never replaces a good copy)
    if exists(p) and not nobak then
        local okO, old = pcall(utils.read_file, p)
        if okO and whole(old) then
            pcall(fs.remove, p .. ".bak"); pcall(fs.copy, p, p .. ".bak")
        end
    end
    pcall(fs.rename, tmp, p)
    -- the swap only counts once the file really holds the new text (a refused rename reports no error)
    local okV, swapped = pcall(utils.read_file, p)
    if okV and swapped == text then
        pcall(fs.remove, tmp)
        return true
    end
    pcall(utils.write_file, p, text)
    pcall(fs.remove, tmp)
    local okC, now = pcall(utils.read_file, p)
    return okC and now == text
end

local function digits(v)
    local s = tostring(v or ""):match("^%s*(%d+)%s*$")
    return s
end

-- ---------------------------------------------------------------- settings & history

local FILES = { settings = "settings.json", history = "history.json", matches = "matches.json" }

---@ffi
--- Read one of the feature's files: settings, history or matches. "" when it does not exist yet.
---@param name string
---@return string
function sgRead(name)
    local f = FILES[tostring(name)]
    if not f then return ERR end
    local p = fs.join(data_dir(), f)
    local v = read_path(p)
    -- a read error (locked file) is reported, so the page tries again instead of using an older copy
    if v == ERR then return ERR end
    -- an empty or damaged file that exists: the last good copy is used
    if not whole(v) and (exists(p) or exists(p .. ".bak")) then
        local b = read_path(p .. ".bak")
        if b ~= ERR and whole(b) then return b end
        if b == ERR then return ERR end
    end
    return v
end

---@ffi
--- Save one of the feature's files: settings, history or matches (JSON, at most 16 MB).
---@param name string
---@param json string
---@return boolean
function sgWrite(name, json)
    local f = FILES[tostring(name)]
    json = tostring(json or "")
    if not f or not whole(json) then return false end
    return write_path(fs.join(data_dir(), f), json, 16000000)
end

---@ffi
--- The last good copy (<file>.bak) of one of the feature's files, or "" when there is none that looks whole.
---@param name string
---@return string
function sgReadBak(name)
    local f = FILES[tostring(name)]
    if not f then return "" end
    local b = read_path(fs.join(data_dir(), f) .. ".bak")
    if b ~= ERR and whole(b) then return b end
    return ""
end

---@ffi
--- Move a damaged file out of the way (kept as <name>.bad-<time>.json). True when it is no longer in place.
---@param name string
---@return boolean
function sgSetAside(name)
    local f = FILES[tostring(name)]
    if not f then return false end
    local p = fs.join(data_dir(), f)
    if not exists(p) then return true end
    local aside = fs.join(data_dir(), string.format("%s.bad-%d.json", (f:gsub("%.json$", "")), math.floor(utils.time())))
    pcall(fs.remove, aside)
    pcall(fs.rename, p, aside)
    return not exists(p) and exists(aside)
end

-- ---------------------------------------------------------------- API key (kept apart from settings)

local function key_path() return fs.join(data_dir(), "key.txt") end

local function read_key()
    local v = read_path(key_path())
    if v == ERR then return "" end
    return (v:gsub("%s", ""))
end

---@ffi
--- Is an API key saved? Returns its last 4 characters, or "" when there is none.
---@return string
function sgKeyHint()
    local k = read_key()
    if k == "" then return "" end
    return k:sub(-4)
end

---@ffi
--- Save the SteamGridDB API key ("" removes it).
---@param key string
---@return boolean
function sgSetKey(key)
    key = tostring(key or ""):gsub("%s", "")
    if key == "" then
        for _, sfx in ipairs({ "", ".bak", ".tmp" }) do pcall(fs.remove, key_path() .. sfx) end
        return not exists(key_path())
    end
    if #key > 128 or not key:match("^[%w%-_]+$") then return false end
    return write_path(key_path(), key, 200, true)
end

-- ---------------------------------------------------------------- API calls

---@ffi
--- GET a SteamGridDB API path (like "grids/steam/620?page=0"). Returns {status, body}.
--- status 0 = no key or no connection (body says which).
---@param path string
---@return table
function sgApi(path)
    path = tostring(path or "")
    -- only real ".." path parts are refused (a game name like "Oh...Sir!" is fine)
    local p0 = path:match("^[^?]*") or ""
    if p0:match("^%.%./") or p0:find("/%.%./") or p0:match("/%.%.$") or p0 == ".." or path:match("^/") or path:match("^%a+://") then
        return { status = 0, body = "bad path" }
    end
    local key = read_key()
    if key == "" then return { status = 0, body = "nokey" } end
    local ok, res, err = pcall(http.request, API .. path, {
        method = "GET",
        headers = { ["Accept"] = "application/json", ["Authorization"] = "Bearer " .. key },
        timeout = 20,
        -- never send the key on to another host
        follow_redirects = false,
        user_agent = "Vaporkit/1.1",
    })
    if not ok or not res then
        return { status = 0, body = "net:" .. tostring(ok and err or res) }
    end
    return { status = res.status or 0, body = res.body or "" }
end

-- ---------------------------------------------------------------- downloads (sent to the page in parts)

-- Images are read once and turned into base64 once; the page then takes it in parts
-- (one call can't carry a 10 MB picture). Only the last few are kept, and each is freed when taken.
local CHUNK = 4 * 1024 * 1024
local MAX_BYTES = 40 * 1024 * 1024
local blobs, order, seq = {}, {}, 0

local function keep(b64, ext)
    seq = seq + 1
    local id = "b" .. tostring(seq)
    blobs[id] = { data = b64, ext = ext }
    order[#order + 1] = id
    while #order > 3 do
        blobs[table.remove(order, 1)] = nil
    end
    return id
end

local function ext_of(url, bytes)
    if bytes then
        if bytes:sub(1, 8) == "\137PNG\r\n\26\n" then return "png" end
        if bytes:sub(1, 3) == "\255\216\255" then return "jpg" end
        if bytes:sub(1, 4) == "RIFF" and bytes:sub(9, 12) == "WEBP" then return "webp" end
        if bytes:sub(1, 3) == "GIF" then return "gif" end
    end
    local e = tostring(url or ""):lower():match("%.(%a+)$") or "png"
    if e == "jpeg" or e == "jfif" then e = "jpg" end
    return e
end

local function allowed_image(url)
    return url:match("^https://cdn%d*%.steamgriddb%.com/") ~= nil
        or url:match("^https://shared%.[%w]+%.steamstatic%.com/") ~= nil
        or url:match("^https://steamcdn%-a%.akamaihd%.net/") ~= nil
        or url:match("^https://cdn%.[%w]+%.steamstatic%.com/") ~= nil
end

---@ffi
--- Download an image (SteamGridDB or Steam CDN only). Returns JSON {id, parts, ext, bytes} or {error}.
---@param url string
---@return string
function sgDownload(url)
    url = tostring(url or "")
    if not allowed_image(url) then return '{"error":"blocked"}' end
    seq = seq + 1
    local tmp = fs.join(data_dir(), "dl-" .. tostring(seq) .. ".tmp")
    local ok, res, err = pcall(http.download, url, tmp, { timeout = 20 })
    if not ok or not res then
        pcall(fs.remove, tmp)
        return '{"error":"net"}'
    end
    if res.status ~= 200 then
        pcall(fs.remove, tmp)
        return string.format('{"error":"http %d"}', tonumber(res.status) or 0)
    end
    local okS, size = pcall(fs.file_size, tmp)
    if okS and tonumber(size) and tonumber(size) > MAX_BYTES then
        pcall(fs.remove, tmp)
        return '{"error":"too big"}'
    end
    local bytes = read_bin(tmp)
    pcall(fs.remove, tmp)
    if not bytes or #bytes == 0 then return '{"error":"empty"}' end
    if #bytes > MAX_BYTES then return '{"error":"too big"}' end
    local ext = ext_of(url, bytes)
    local b64 = utils.base64_encode(bytes)
    local n = #bytes
    bytes = nil
    local id = keep(b64, ext)
    return string.format('{"id":"%s","parts":%d,"ext":"%s","bytes":%d}', id, math.ceil(#b64 / CHUNK), ext, n)
end

---@ffi
--- Forget a downloaded image the page no longer needs.
---@param id string
---@return boolean
function sgDrop(id)
    blobs[tostring(id)] = nil
    collectgarbage("collect")
    return true
end

---@ffi
--- One part of a downloaded image as base64 ("" when gone). The last part frees it.
---@param id string
---@param index number
---@return string
function sgPart(id, index)
    local b = blobs[tostring(id)]
    if not b then return "" end
    local i = math.floor(tonumber(index) or 0)
    local part = b.data:sub(i * CHUNK + 1, (i + 1) * CHUNK)
    if (i + 1) * CHUNK >= #b.data then
        blobs[tostring(id)] = nil
        collectgarbage("collect")
    end
    return part
end

-- ---------------------------------------------------------------- the artwork Steam uses now (for undo)

-- Steam keeps custom artwork in userdata/<account>/config/grid/
--   <appid>p.ext = cover, <appid>.ext = wide cover, <appid>_hero.ext = background, <appid>_logo.ext = logo
--   <appid>_icon.ext = icon (ours: Steam itself doesn't read it for Steam games, see the icons part below)
local SUFFIX = { [0] = "p", [1] = "_hero", [2] = "_logo", [3] = "", [4] = "_icon" }
local IMG = { png = true, jpg = true, jpeg = true, webp = true, gif = true }
-- icons: only the types we write ourselves (an .ico of another tool is never touched)
local ICON_IMG = { png = true, jpg = true, jpeg = true }

local function grid_dir(account)
    local a = digits(account)
    if not a then return nil end
    return fs.join(millennium.steam_path(), "userdata", a, "config", "grid")
end

local function current_file(account, appid, kind)
    local dir = grid_dir(account)
    local id = digits(appid)
    local sfx = SUFFIX[tonumber(kind) or -1]
    if not dir or not id or not sfx then return nil, "ERR" end
    -- no grid folder yet: Steam shows its own art for every game
    if not exists(dir) then return nil end
    local ok, list = pcall(fs.list, dir)
    -- can't look: never treat that as "nothing to keep"
    if not ok or type(list) ~= "table" then return nil, "ERR" end
    local want = (id .. sfx):lower()
    kind = tonumber(kind)
    for _, e in ipairs(list) do
        local name = tostring(e.name or ""):lower()
        local stem, ext = name:match("^(.-)%.(%a+)$")
        if e.is_file ~= false and stem == want and ext and (kind == 4 and ICON_IMG or IMG)[ext] then return e.path or fs.join(dir, e.name), ext end
    end
    return nil
end

---@ffi
--- Before artwork is replaced: copy the custom picture Steam uses now (if any) into backups/.
--- Returns the backup's file name, or "" when Steam shows its own artwork (nothing to keep).
---@param account string
---@param appid string
---@param kind number
---@return string
function sgBackup(account, appid, kind)
    local p, ext = current_file(account, appid, kind)
    if not p then return ext == "ERR" and ERR or "" end
    if ext == "jpeg" then ext = "jpg" end
    seq = seq + 1
    local name = string.format("%s_%d_%d-%d.%s", digits(appid), tonumber(kind) or 0, math.floor(utils.time()), seq, ext)
    local dest = fs.join(backup_dir(), name)
    local ok, copied = pcall(fs.copy, p, dest)
    if ok and copied ~= false and exists(dest) and same_size(p, dest) then return name end
    -- a cut-off copy must never count as the backup
    pcall(fs.remove, dest)
    return ERR
end

---@ffi
--- Load a backup into memory for the page to take in parts (like sgDownload). JSON {id, parts, ext} or {error}.
---@param name string
---@return string
function sgLoadBackup(name)
    name = tostring(name or "")
    if not name:match("^%d+_%d_%d+%-?%d*%.%a+$") then return '{"error":"bad name"}' end
    local bytes = read_bin(fs.join(backup_dir(), name))
    if not bytes then return '{"error":"missing"}' end
    local ext = name:match("%.(%a+)$")
    local b64 = utils.base64_encode(bytes)
    bytes = nil
    local id = keep(b64, ext)
    return string.format('{"id":"%s","parts":%d,"ext":"%s"}', id, math.ceil(#b64 / CHUNK), ext)
end

---@ffi
--- Delete every backup that is not in the given list (JSON array of names still used by the history).
---@param keepJson string
---@return number
function sgPrune(keepJson)
    local keepSet = {}
    for n in tostring(keepJson or ""):gmatch('"([^"]+)"') do keepSet[n] = true end
    local ok, list = pcall(fs.list, backup_dir())
    if not ok or type(list) ~= "table" then return 0 end
    local removed = 0
    for _, e in ipairs(list) do
        local n = tostring(e.name or "")
        -- never a backup made in the last 3 days (its change may not have been saved if Steam closed suddenly)
        local t = tonumber(n:match("^%d+_%d_(%d+)")) or 0
        if n:match("^%d+_%d_%d+%-?%d*%.%a+$") and not keepSet[n] and (utils.time() - t) > 259200 then
            pcall(fs.remove, e.path or fs.join(backup_dir(), n))
            removed = removed + 1
        end
    end
    return removed
end

---@ffi
--- Which games have custom artwork, from Steam's grid folder. JSON {"<appid>":[kinds...]}.
---@param account string
---@return string
function sgCustomList(account)
    local dir = grid_dir(account)
    if not dir or not exists(dir) then return "{}" end
    local ok, list = pcall(fs.list, dir)
    -- "" = could not read the folder (the frontend then changes nothing); "{}" = no custom artwork
    if not ok or type(list) ~= "table" then return "" end
    local map = {}
    for _, e in ipairs(list) do
        local name = tostring(e.name or ""):lower()
        local stem, ext = name:match("^(.-)%.(%a+)$")
        if stem and ext and IMG[ext] then
            local id, sfx = stem:match("^(%d+)(.*)$")
            local kind = nil
            if sfx == "p" then kind = 0 elseif sfx == "_hero" then kind = 1 elseif sfx == "_logo" then kind = 2 elseif sfx == "" then kind = 3 elseif sfx == "_icon" and ICON_IMG[ext] then kind = 4 end
            if id and kind then
                map[id] = map[id] or {}
                map[id][#map[id] + 1] = kind
            end
        end
    end
    local parts = {}
    for id, kinds in pairs(map) do
        local ks = {}
        for i, k in ipairs(kinds) do ks[i] = tostring(k) end
        parts[#parts + 1] = string.format('"%s":[%s]', id, table.concat(ks, ","))
    end
    return "{" .. table.concat(parts, ",") .. "}"
end

---@ffi
--- Size and file count of the backups folder. JSON {size, files}.
---@return string
function sgBackupInfo()
    local ok, list = pcall(fs.list, backup_dir())
    local size, n = 0, 0
    if ok and type(list) == "table" then
        for _, e in ipairs(list) do
            n = n + 1
            local s = tonumber(e.size)
            if not s then
                local okS, v = pcall(fs.file_size, e.path or "")
                s = okS and tonumber(v) or 0
            end
            size = size + (s or 0)
        end
    end
    return string.format('{"size":%d,"files":%d}', size, n)
end

-- ---------------------------------------------------------------- icons (kind 4)

-- Steam has no call for a game's icon, so it is written where Steam reads icons from:
--   userdata/<account>/config/grid/<appid>_icon.png   ours (what the history and presets copy; non-Steam games use it)
--   appcache/librarycache/<appid>/<icon hash>.jpg      what Steam draws for a Steam game (the original is kept as .sl_orig)
-- Steam may download its own icon again after an update; then it is simply Steam's again.
local ORIG = ".sl_orig"
local MAX_ICON = 8 * 1024 * 1024

local function cache_icon_paths(appid, hash)
    local out = {}
    local id = digits(appid)
    if not id then return out end
    local cache = fs.join(millennium.steam_path(), "appcache", "librarycache")
    local h = tostring(hash or ""):lower()
    if h:match("^%x+$") and #h >= 20 and #h <= 64 then
        local p = fs.join(cache, id, h .. ".jpg")
        if exists(p) or exists(p .. ORIG) then out[#out + 1] = p end
    end
    -- older Steam layout
    local old = fs.join(cache, id .. "_icon.jpg")
    if exists(old) or exists(old .. ORIG) then out[#out + 1] = old end
    return out
end

local function is_png(b) return b and b:sub(1, 8) == "\137PNG\r\n\26\n" end
local function is_jpg(b) return b and b:sub(1, 3) == "\255\216\255" end

local function write_bin(p, bytes)
    local tmp = p .. ".tmp"
    pcall(fs.remove, tmp)
    local f = io.open(tmp, "wb")
    if not f then return false end
    f:write(bytes)
    f:close()
    local back = read_bin(tmp)
    if back ~= bytes then pcall(fs.remove, tmp) return false end
    pcall(fs.remove, p)
    local ok, moved = pcall(fs.rename, tmp, p)
    if ok and moved ~= false and exists(p) and read_bin(p) == bytes then return true end
    -- rename refused: write it in place, then check it
    pcall(fs.remove, tmp)
    local f2 = io.open(p, "wb")
    if not f2 then return false end
    f2:write(bytes)
    f2:close()
    return read_bin(p) == bytes
end

-- copy that is checked byte for byte (a cut-off copy never counts as the original)
local function safe_copy(from, to)
    local b = read_bin(from)
    if not b or #b == 0 then return false end
    return write_bin(to, b)
end

-- removes our icon files of a game (png/jpg only), except the one named keep
local function remove_icon_files(dir, id, keep)
    local ok, list = pcall(fs.list, dir)
    if not ok or type(list) ~= "table" then return end
    for _, e in ipairs(list) do
        local n = tostring(e.name or ""):lower()
        local ext = n:match("^" .. id .. "_icon%.(%a+)$")
        if ext and ICON_IMG[ext] and n ~= keep then pcall(fs.remove, e.path or fs.join(dir, e.name)) end
    end
end

-- every Steam icon file of a game we wrote over (any hash: the game's icon hash may have changed since)
local function cache_origs(id)
    local out = {}
    local cache = fs.join(millennium.steam_path(), "appcache", "librarycache")
    local d = fs.join(cache, id)
    local ok, list = pcall(fs.list, d)
    if ok and type(list) == "table" then
        for _, e in ipairs(list) do
            local n = tostring(e.name or "")
            if n:sub(-#ORIG) == ORIG then out[#out + 1] = fs.join(d, n:sub(1, #n - #ORIG)) end
        end
    end
    local old = fs.join(cache, id .. "_icon.jpg")
    if exists(old .. ORIG) then out[#out + 1] = old end
    return out
end

-- returns JSON {"ok":true,"path":"...","steam":n} (steam = how many of Steam's own icon files now show it) or {"error":...}
local function put_icon(account, appid, hash, bytes, shortcut)
    local dir = grid_dir(account)
    local id = digits(appid)
    if not dir or not id then return '{"error":"bad id"}' end
    if not bytes or #bytes == 0 then return '{"error":"empty"}' end
    if #bytes > MAX_ICON then return '{"error":"too big"}' end
    local ext = is_png(bytes) and "png" or (is_jpg(bytes) and "jpg" or nil)
    if not ext then return '{"error":"not png"}' end
    -- a Steam game shows only Steam's own icon file: with none to write over, nothing would change
    local paths = cache_icon_paths(id, hash)
    if not shortcut and #paths == 0 then return '{"error":"no steam icon"}' end
    pcall(fs.create_directories, dir)
    local name = id .. "_icon." .. ext
    local mine = fs.join(dir, name)
    if not write_bin(mine, bytes) then return '{"error":"write"}' end
    remove_icon_files(dir, id, name)
    local n = 0
    for _, p in ipairs(paths) do
        if exists(p) and not exists(p .. ORIG) then safe_copy(p, p .. ORIG) end
        -- only write over Steam's file once its original is safe
        if exists(p .. ORIG) and write_bin(p, bytes) then n = n + 1 end
    end
    if not shortcut and n == 0 then
        pcall(fs.remove, mine)
        return '{"error":"write"}'
    end
    return string.format('{"ok":true,"path":"%s","steam":%d}', (mine:gsub("\\", "/")), n)
end

local B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local B64I = {}
for i = 1, 64 do B64I[B64:byte(i)] = i - 1 end
local function b64decode(s)
    s = tostring(s or ""):gsub("[^%w%+/=]", "")
    local out, n = {}, 0
    for i = 1, #s - 3, 4 do
        local a, b, c, d = B64I[s:byte(i)], B64I[s:byte(i + 1)], B64I[s:byte(i + 2)], B64I[s:byte(i + 3)]
        if not a or not b then return nil end
        local v = a * 262144 + b * 4096 + (c or 0) * 64 + (d or 0)
        n = n + 1
        out[n] = string.char(math.floor(v / 65536) % 256)
        if c then n = n + 1 out[n] = string.char(math.floor(v / 256) % 256) end
        if d then n = n + 1 out[n] = string.char(v % 256) end
    end
    return table.concat(out)
end

---@ffi
--- Set a game's icon. source: "url" (SteamGridDB/Steam picture), "backup" (a file in backups/), "preset" ("<preset id>/<file>"), "b64" (a picture from your PC).
--- JSON {"ok":true,"path":...,"steam":n} or {"error":...}.
---@param account string
---@param appid string
---@param hash string
---@param source string
---@param ref string
---@param shortcut boolean
---@return string
function sgIconSet(account, appid, hash, source, ref, shortcut)
    source = tostring(source or "")
    ref = tostring(ref or "")
    local bytes
    if source == "url" then
        if not allowed_image(ref) then return '{"error":"blocked"}' end
        seq = seq + 1
        local tmp = fs.join(data_dir(), "dl-" .. tostring(seq) .. ".tmp")
        local ok, res = pcall(http.download, ref, tmp, { timeout = 20 })
        if not ok or not res or res.status ~= 200 then pcall(fs.remove, tmp) return '{"error":"net"}' end
        bytes = read_bin(tmp)
        pcall(fs.remove, tmp)
    elseif source == "backup" then
        if not ref:match("^%d+_%d_%d+%-?%d*%.%a+$") then return '{"error":"bad name"}' end
        bytes = read_bin(fs.join(backup_dir(), ref))
    elseif source == "preset" then
        local pid, file = ref:match("^(%d+)/([%w_]+%.%a+)$")
        if not pid then return '{"error":"bad name"}' end
        bytes = read_bin(fs.join(data_dir(), "presets", pid, file))
    elseif source == "b64" then
        if #ref > MAX_ICON * 2 then return '{"error":"too big"}' end
        bytes = b64decode(ref)
    else
        return '{"error":"bad source"}'
    end
    if not bytes then return '{"error":"missing"}' end
    return put_icon(account, appid, hash, bytes, shortcut == true)
end

---@ffi
--- Back to Steam's own icon: our file goes, Steam's original files come back. JSON {"ok":true} or {"error":...}.
---@param account string
---@param appid string
---@param hash string
---@return string
function sgIconClear(account, appid, hash)
    local dir = grid_dir(account)
    local id = digits(appid)
    if not dir or not id then return '{"error":"bad id"}' end
    local bad = 0
    for _, p in ipairs(cache_origs(id)) do
        local orig = read_bin(p .. ORIG)
        -- the original goes away only once it is back in place, byte for byte
        if orig and #orig > 0 and write_bin(p, orig) then pcall(fs.remove, p .. ORIG) else bad = bad + 1 end
    end
    if bad > 0 then return '{"error":"restore"}' end
    if exists(dir) then remove_icon_files(dir, id) end
    return '{"ok":true}'
end

-- ---------------------------------------------------------------- presets (whole artwork backups)

-- <data>/presets/<id>/  a copy of every custom picture in the grid folder, plus manifest.json:
--   {"name":..., "at":..., "account":..., "auto":bool, "files":[{"appid":..,"kind":..,"file":..}]}
-- a preset folder holds files only: remove them, then the folder
local function remove_dir(d)
    local ok, list = pcall(fs.list, d)
    if ok and type(list) == "table" then
        for _, f in ipairs(list) do pcall(fs.remove, f.path or fs.join(d, f.name)) end
    end
    pcall(fs.remove, d)
    if exists(d) then pcall(function() fs.remove_all(d) end) end
end

-- Millennium registers lua-cjson as "json" (older builds: "cjson"); without it manifests are passed on unchecked
local json_ok, json_lib = pcall(require, "json")
if not json_ok or type(json_lib) ~= "table" then json_ok, json_lib = pcall(require, "cjson") end
local function valid_json(text)
    if not json_ok or type(json_lib) ~= "table" or type(json_lib.decode) ~= "function" then return true end
    local ok, v = pcall(json_lib.decode, text)
    return ok and type(v) == "table"
end

local function presets_dir()
    local d = fs.join(data_dir(), "presets")
    pcall(fs.create_directories, d)
    return d
end

local function json_str(s)
    return '"' .. tostring(s):gsub('[%c"\\]', function(c)
        if c == '"' then return '\\"' elseif c == "\\" then return "\\\\" end
        return string.format("\\u%04x", c:byte())
    end) .. '"'
end

local function grid_images(account)
    local dir = grid_dir(account)
    local out = {}
    if not dir or not exists(dir) then return out, dir end
    local ok, list = pcall(fs.list, dir)
    if not ok or type(list) ~= "table" then return nil, dir end
    for _, e in ipairs(list) do
        local name = tostring(e.name or "")
        local stem, ext = name:lower():match("^(.-)%.(%a+)$")
        if stem and ext and IMG[ext] then
            local id, sfx = stem:match("^(%d+)(.*)$")
            local kind = nil
            if sfx == "p" then kind = 0 elseif sfx == "_hero" then kind = 1 elseif sfx == "_logo" then kind = 2 elseif sfx == "" then kind = 3 elseif sfx == "_icon" and ICON_IMG[ext] then kind = 4 end
            if id and kind then out[#out + 1] = { appid = id, kind = kind, name = name, path = e.path or fs.join(dir, name) } end
        end
    end
    return out, dir
end

---@ffi
--- Save every custom picture of this account as a preset. JSON {"id":..,"count":n} or {"error":...}.
---@param account string
---@param name string
---@param auto boolean
---@return string
function sgPresetSave(account, name, auto)
    local a = digits(account)
    if not a then return '{"error":"bad account"}' end
    local imgs = grid_images(a)
    if not imgs then return '{"error":"read"}' end
    if #imgs == 0 then return '{"error":"none"}' end
    seq = seq + 1
    local id = tostring(math.floor(utils.time())) .. tostring(seq % 100)
    local d = fs.join(presets_dir(), id)
    pcall(fs.create_directories, d)
    local files = {}
    for _, img in ipairs(imgs) do
        local dest = fs.join(d, img.name)
        local ok, copied = pcall(fs.copy, img.path, dest)
        if not ok or copied == false or not exists(dest) or not same_size(img.path, dest) then
            -- a preset missing pictures would restore wrongly: drop it whole
            remove_dir(d)
            return '{"error":"copy"}'
        end
        files[#files + 1] = string.format('{"appid":%d,"kind":%d,"file":%s}', tonumber(img.appid) or 0, img.kind, json_str(img.name))
    end
    -- the page keeps names to 80 characters; bytes are only capped (Arabic is 2 bytes a character)
    local nm = tostring(name or "")
    if #nm > 400 then nm = "Backup" end
    local manifest = string.format('{"name":%s,"at":%d,"account":"%s","auto":%s,"files":[%s]}', json_str(nm), math.floor(utils.time()), a, auto and "true" or "false", table.concat(files, ","))
    if not write_path(fs.join(d, "manifest.json"), manifest, 4 * 1024 * 1024, true) then
        remove_dir(d)
        return '{"error":"write"}'
    end
    return string.format('{"id":"%s","count":%d}', id, #imgs)
end

---@ffi
--- Every preset: JSON array of manifests (with files) plus each preset's size on disk.
---@return string
function sgPresetList()
    local ok, list = pcall(fs.list, presets_dir())
    if not ok or type(list) ~= "table" then return "[]" end
    local out = {}
    for _, e in ipairs(list) do
        local id = tostring(e.name or "")
        if id:match("^%d+$") then
            local d = e.path or fs.join(presets_dir(), id)
            local m = read_path(fs.join(d, "manifest.json"))
            -- a manifest that is not real JSON would make the whole list unreadable: that preset is left out
            if m ~= ERR and whole(m) and valid_json(m) then
                local size = 0
                local okL, fl = pcall(fs.list, d)
                if okL and type(fl) == "table" then
                    for _, f in ipairs(fl) do
                        local s = tonumber(f.size)
                        if not s then local okS, v = pcall(fs.file_size, f.path or "") s = okS and tonumber(v) or 0 end
                        size = size + (s or 0)
                    end
                end
                out[#out + 1] = string.format('{"id":"%s","size":%d,"m":%s}', id, size, m)
            end
        end
    end
    return "[" .. table.concat(out, ",") .. "]"
end

---@ffi
--- Load one picture of a preset for the page (like sgLoadBackup). JSON {id, parts, ext} or {error}.
---@param pid string
---@param file string
---@return string
function sgPresetLoad(pid, file)
    pid = tostring(pid or "")
    file = tostring(file or "")
    if not pid:match("^%d+$") or not file:match("^[%w_]+%.%a+$") then return '{"error":"bad name"}' end
    local bytes = read_bin(fs.join(presets_dir(), pid, file))
    if not bytes then return '{"error":"missing"}' end
    local ext = ext_of(file, bytes)
    local b64 = utils.base64_encode(bytes)
    bytes = nil
    local id = keep(b64, ext)
    return string.format('{"id":"%s","parts":%d,"ext":"%s"}', id, math.ceil(#b64 / CHUNK), ext)
end

---@ffi
--- Is the picture a game shows now (custom) byte for byte the same as a preset's file? (restore skips those)
---@param account string
---@param appid string
---@param kind number
---@param pid string
---@param file string
---@return boolean
function sgPresetSame(account, appid, kind, pid, file)
    pid = tostring(pid or "")
    file = tostring(file or "")
    if not pid:match("^%d+$") or not file:match("^[%w_]+%.%a+$") then return false end
    local p = current_file(account, appid, kind)
    if not p then return false end
    local a = read_bin(p)
    return a ~= nil and #a > 0 and a == read_bin(fs.join(presets_dir(), pid, file))
end

---@ffi
--- Delete a preset (only folders named by a preset id inside presets/).
---@param pid string
---@return boolean
function sgPresetDelete(pid)
    pid = tostring(pid or "")
    if not pid:match("^%d+$") then return false end
    local d = fs.join(presets_dir(), pid)
    if not exists(d) then return true end
    remove_dir(d)
    return not exists(d)
end

-- downloads left behind by a crash
pcall(function()
    local d = fs.join(millennium.steam_path(), "millennium-steamgrid")
    if not exists(d) then return end
    local ok, list = pcall(fs.list, d)
    if ok and type(list) == "table" then
        for _, e in ipairs(list) do
            if tostring(e.name or ""):match("^dl%-%d+%.tmp$") then pcall(fs.remove, e.path or fs.join(d, e.name)) end
        end
    end
end)

logger:info("SteamGrid Artwork backend ready")

return {}
