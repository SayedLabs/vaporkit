-- Updates Vaporkit itself: puts the newest release from GitHub in place of the plugin file. Steam's next start uses it.
-- Nothing here takes a value from its caller: where to look, what to fetch and which file is replaced are fixed below,
-- so the worst a web page could do by calling it is install the newest official version.
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")
local http       = require("http")
local bit        = require("bit")

local ID        = "com.sayedlabs.suite"
local FILE      = "vaporkit.star"
local LATEST    = "https://api.github.com/repos/SayedLabs/vaporkit/releases/latest"
local DOWNLOAD  = "https://github.com/SayedLabs/vaporkit/releases/download/%s/" .. FILE
local AGENT     = "Vaporkit"
local MAX_BYTES = 32 * 1024 * 1024

local json_ok, json = pcall(require, "json")
if not json_ok then json_ok, json = pcall(require, "cjson") end

-- ---------------------------------------------------------------- versions

-- "v1.5.4" or "1.5.4" -> { 1, 5, 4 }; anything else -> nil
local function parts(v)
    local a, b, c = tostring(v or ""):match("^v?(%d+)%.(%d+)%.(%d+)$")
    if not a then return nil end
    return { tonumber(a), tonumber(b), tonumber(c) }
end

-- below 0: a is older than b, 0: the same, above 0: a is newer
local function compare(a, b)
    for i = 1, 3 do
        if a[i] ~= b[i] then return a[i] - b[i] end
    end
    return 0
end

-- ---------------------------------------------------------------- the plugin file (.star)

local function u32(s, i)
    local a, b, c, d = s:byte(i, i + 3)
    if not d then return nil end
    return a + b * 256 + c * 65536 + d * 16777216
end

-- LZ4 block with its size in front, as Millennium packs it (only used for the small header part)
local function unpack_lz4(s)
    local size = u32(s, 1)
    if not size or size > 65536 then return nil end
    local out, n, i = {}, 0, 5
    local function long(len)
        if len < 15 then return len end
        while true do
            local b = s:byte(i)
            if not b then return nil end
            i = i + 1
            len = len + b
            if b ~= 255 then return len end
        end
    end
    while i <= #s do
        local token = s:byte(i)
        i = i + 1
        local lit = long(math.floor(token / 16))
        if not lit or i + lit - 1 > #s or n + lit > size then return nil end
        for k = i, i + lit - 1 do
            n = n + 1
            out[n] = s:sub(k, k)
        end
        i = i + lit
        if i > #s then break end
        local lo, hi = s:byte(i, i + 1)
        if not hi then return nil end
        i = i + 2
        local back = lo + hi * 256
        local len = long(token % 16)
        if not len or back == 0 or back > n or n + len + 4 > size then return nil end
        for _ = 1, len + 4 do
            n = n + 1
            out[n] = out[n - back]
        end
    end
    return n == size and table.concat(out) or nil
end

-- a text value of the header (MessagePack: each name and value has its length in front)
local function text_of(meta, key)
    local _, e = meta:find(string.char(0xa0 + #key) .. key, 1, true)
    local t = e and meta:byte(e + 1)
    if not t then return nil end
    if t >= 0xa0 and t <= 0xbf then return meta:sub(e + 2, e + 1 + t - 0xa0) end
    if t == 0xd9 then return meta:sub(e + 3, e + 2 + (meta:byte(e + 2) or 0)) end
    return nil
end

-- the id and version written in a plugin file; nil when it is not one
local function read_star(path)
    local f = io.open(path, "rb")
    if not f then return nil end
    local function at(pos, len)
        f:seek("set", pos)
        local s = f:read(len)
        return s and #s == len and s or nil
    end
    local function read()
        local start = 0
        local head = at(0, 4)
        if head and head ~= "STAR" then
            start = 4 + u32(head, 1)
            head = at(start, 4)
        end
        if head ~= "STAR" then return nil end
        local count = at(start + 6, 1)
        for i = 0, (count and count:byte() or 0) - 1 do
            local e = at(start + 12 + i * 256, 28)
            if not e then return nil end
            if e:byte(1) == 1 then
                local flags, pos, len = e:byte(2), u32(e, 9), u32(e, 17)
                if len > 65536 then return nil end
                local raw = at(start + pos, len)
                if not raw then return nil end
                if flags >= 0x40 then
                    local out = {}
                    for k = 1, #raw do
                        local b = raw:byte(k)
                        if bit.band(flags, 0x40) ~= 0 then b = bit.bxor(b, 0x4d, bit.band(k - 1, 0xff)) end
                        out[k] = string.char(b)
                    end
                    raw = table.concat(out)
                    -- 12 bytes of checksum after every 64 bytes
                    out = {}
                    local p = 1
                    while p <= #raw do
                        local stop = math.min(p + 63, #raw - 12)
                        out[#out + 1] = raw:sub(p, stop)
                        p = stop + 13
                    end
                    raw = table.concat(out)
                end
                if flags >= 0x80 then raw = unpack_lz4(raw) end
                return raw and { id = text_of(raw, "id"), version = text_of(raw, "version") }
            end
        end
        return nil
    end
    local ok, v = pcall(read)
    f:close()
    return ok and v or nil
end

local function plugins_dir()
    local ok, v = pcall(utils.getenv, "MILLENNIUM__PLUGINS_PATH")
    if ok and type(v) == "string" and v ~= "" then return v end
    return fs.join(millennium.steam_path(), "millennium", "plugins")
end

-- Vaporkit's own file, whatever it was named (a second download becomes "vaporkit (1).star"): every copy of it, as
-- { path, version }
local function own_files(dir)
    local ok, list = pcall(fs.list, dir)
    local mine = {}
    for _, e in ipairs(ok and type(list) == "table" and list or {}) do
        local star = e.is_file and tostring(e.name):lower():match("%.star$") and read_star(e.path)
        if star and star.id == ID then
            mine[#mine + 1] = { path = e.path, version = parts(star.version) or { 0, 0, 0 } }
        end
    end
    return mine
end

-- ---------------------------------------------------------------- SHA-256

local K = {
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
}

local function sha256(s)
    local band, bxor, bnot, ror, shr, tobit = bit.band, bit.bxor, bit.bnot, bit.ror, bit.rshift, bit.tobit
    local size = #s
    local tail = "\128" .. string.rep("\0", (55 - size) % 64)
    for i = 7, 0, -1 do tail = tail .. string.char(math.floor(size * 8 / 256 ^ i) % 256) end
    -- the whole blocks are read from the text itself; only the rest is copied
    local whole = size - size % 64
    local rest = s:sub(whole + 1) .. tail
    local h0, h1, h2, h3 = 0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a
    local h4, h5, h6, h7 = 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    local w = {}
    local function block(t, at)
        for i = 0, 15 do
            local a, b, c, d = t:byte(at + i * 4, at + i * 4 + 3)
            w[i + 1] = tobit(a * 16777216 + b * 65536 + c * 256 + d)
        end
        for i = 17, 64 do
            local x, y = w[i - 15], w[i - 2]
            w[i] = tobit(w[i - 16] + bxor(ror(x, 7), ror(x, 18), shr(x, 3)) + w[i - 7] + bxor(ror(y, 17), ror(y, 19), shr(y, 10)))
        end
        local a, b, c, d, e, f, g, h = h0, h1, h2, h3, h4, h5, h6, h7
        for i = 1, 64 do
            local t1 = h + bxor(ror(e, 6), ror(e, 11), ror(e, 25)) + bxor(band(e, f), band(bnot(e), g)) + K[i] + w[i]
            local t2 = bxor(ror(a, 2), ror(a, 13), ror(a, 22)) + bxor(band(a, b), band(a, c), band(b, c))
            h, g, f, e, d, c, b, a = g, f, e, tobit(d + t1), c, b, a, tobit(t1 + t2)
        end
        h0, h1, h2, h3 = tobit(h0 + a), tobit(h1 + b), tobit(h2 + c), tobit(h3 + d)
        h4, h5, h6, h7 = tobit(h4 + e), tobit(h5 + f), tobit(h6 + g), tobit(h7 + h)
    end
    for at = 1, whole, 64 do block(s, at) end
    for at = 1, #rest, 64 do block(rest, at) end
    local out = {}
    for i, v in ipairs({ h0, h1, h2, h3, h4, h5, h6, h7 }) do out[i] = bit.tohex(v) end
    return table.concat(out)
end

-- ---------------------------------------------------------------- the update

local function read_bin(p)
    local f = io.open(p, "rb")
    if not f then return nil end
    local data = f:read("*a")
    f:close()
    return data
end

-- the newest release: { tag, version, sha, size }, or nil and why
local function latest()
    local ok, res = pcall(http.request, LATEST, { timeout = 8, user_agent = AGENT, headers = { Accept = "application/vnd.github+json" } })
    if not ok or type(res) ~= "table" then return nil, "net" end
    if res.status == 404 then return nil, "none" end
    if res.status ~= 200 or not json_ok then return nil, "net" end
    local okJ, r = pcall(json.decode, res.body)
    if not okJ or type(r) ~= "table" then return nil, "net" end
    local version = parts(r.tag_name)
    for _, a in ipairs(type(r.assets) == "table" and r.assets or {}) do
        if version and a.name == FILE then
            local sha = tostring(a.digest or ""):lower():match("^sha256:(%x+)$")
            local size = tonumber(a.size) or 0
            -- without GitHub's checksum the download can't be checked, so it is not installed
            if not sha or #sha ~= 64 or size <= 0 or size > MAX_BYTES then return nil, "page" end
            return { tag = r.tag_name, version = version, sha = sha, size = size }
        end
    end
    return nil, "none"
end

-- did this file arrive whole?
local function good(path, r)
    local data = read_bin(path)
    return data ~= nil and #data == r.size and sha256(data) == r.sha
end

-- is it Vaporkit, in the version its release names?
local function right(path, r)
    local star = read_star(path)
    local v = star and star.id == ID and parts(star.version)
    return v and compare(v, r.version) == 0 or false
end

-- Another program (a virus scanner) can hold a file for a moment: try a few times.
local function replace(from, to)
    for try = 1, 5 do
        local ok, moved = pcall(fs.rename, from, to)
        if ok and moved then return true end
        if try < 5 then pcall(utils.sleep, 200) end
    end
    return false
end

local function update()
    local r, why = latest()
    if not r then return nil, why end
    local dir = plugins_dir()
    local mine, old = own_files(dir), {}
    if #mine == 0 then return nil, "file" end
    for _, m in ipairs(mine) do
        local d = compare(m.version, r.version)
        if d > 0 then return nil, "none" end
        if d < 0 then old[#old + 1] = m.path end
    end
    local name = table.concat(r.version, ".")
    -- every copy is this version already: only the restart is missing
    if #old == 0 then return name end

    -- next to the plugin, so the swap is one step; not named .star, so Millennium never loads a half one
    local tmp = fs.join(dir, "vaporkit-update.tmp")
    pcall(fs.remove, tmp)
    local ok, res = pcall(http.download, DOWNLOAD:format(r.tag), tmp, { timeout = 20, user_agent = AGENT })
    if not ok or type(res) ~= "table" or res.status ~= 200 then
        pcall(fs.remove, tmp)
        return nil, "net"
    end
    if not good(tmp, r) then
        pcall(fs.remove, tmp)
        return nil, "bad"
    end
    -- it is what GitHub has, but not a file this version can put in place: trying again would not help
    if not right(tmp, r) then
        pcall(fs.remove, tmp)
        return nil, "page"
    end
    -- the version from before the update is kept, for going back by hand
    local keep = fs.join(millennium.steam_path(), "millennium-sayedlabs-suite")
    pcall(fs.create_directories, keep)
    keep = fs.join(keep, "vaporkit-previous.star")
    pcall(fs.remove, keep)
    pcall(fs.copy, old[1], keep)
    local before = read_bin(old[1])
    if not before or read_bin(keep) ~= before then
        pcall(fs.remove, tmp)
        return nil, "write"
    end
    -- Usually there is one file. With more, Millennium decides which one it loads, so all of them get the new version.
    for i = #old, 2, -1 do
        local copy = tmp .. i
        pcall(fs.remove, copy)
        pcall(fs.copy, tmp, copy)
        local done = good(copy, r) and replace(copy, old[i]) and good(old[i], r)
        pcall(fs.remove, copy)
        if not done then
            pcall(fs.remove, tmp)
            return nil, "write"
        end
    end
    local done = replace(tmp, old[1]) and good(old[1], r)
    pcall(fs.remove, tmp)
    if not done then return nil, "write" end
    return name
end

local last = ""

---@ffi
--- Install the newest release. JSON: {"version":"1.6.0"} once it is in place (Steam's next start uses it), or {"error":...}:
--- net (GitHub not reached), none (no newer release), bad (the download was not right), page (only by hand, from its page),
--- file (own file not found), write.
---@return string
function vkUpdate()
    last = '{"busy":true}'
    local ok, version, why = pcall(update)
    if ok and version then last = '{"version":"' .. version .. '"}'
    else last = '{"error":"' .. (ok and why or "write") .. '"}' end
    return last
end

---@ffi
--- What the last vkUpdate() answered; {"busy":true} while it works. Millennium stops waiting after 30 seconds.
---@return string
function vkUpdated()
    return last
end

return {}
