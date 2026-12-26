-- Size on Disk: the size of a non-Steam game's folder (Steam games get their size from Steam itself).
--
-- Every feature shares one Lua state, so a long walk would hold all of them up. The walk is therefore done in
-- small steps: each call works for at most STEP seconds and returns "pending"; the page simply asks again on its
-- next heartbeat until the walk is done. Results are kept in <Steam>/millennium-sayedlabs-suite/disk-sizes.json
-- and reused while the folder looks unchanged (its own write time and that of its first-level folders) and the
-- result is less than MAX_AGE old.
local millennium = require("millennium")
local utils      = require("utils")
local fs         = require("fs")
local logger     = require("logger")
local json_ok, json = pcall(require, "json")
if not json_ok then json_ok, json = pcall(require, "cjson") end

local STEP        = 0.15    -- seconds of work per call
local MAX_ENTRIES = 1500000 -- a folder this big is not a game folder: stop there and say "more than"
local MAX_AGE     = 3 * 24 * 3600 -- measure again after 3 days even if nothing seems changed
local MAX_CACHE   = 500

local cache -- key -> { size, files, sig, at, partial }
local job   -- the walk in progress: { key, path, sig, pending, size, files, seen, at }

local function file()
    local d = fs.join(millennium.steam_path(), "millennium-sayedlabs-suite")
    pcall(fs.create_directories, d)
    return fs.join(d, "disk-sizes.json")
end

local function load()
    if cache then return cache end
    cache = {}
    if not json_ok then return cache end
    local okE, exists = pcall(fs.exists, file())
    if not okE or not exists then return cache end
    local ok, raw = pcall(utils.read_file, file())
    if not ok or type(raw) ~= "string" or raw == "" then return cache end
    local okD, t = pcall(json.decode, raw)
    if okD and type(t) == "table" then
        for k, v in pairs(t) do
            if type(k) == "string" and type(v) == "table" and tonumber(v.size) and type(v.sig) == "string" then cache[k] = v end
        end
    end
    return cache
end

local function save()
    if not json_ok or not cache then return end
    local keys = {}
    for k in pairs(cache) do keys[#keys + 1] = k end
    if #keys > MAX_CACHE then
        table.sort(keys, function(a, b) return (tonumber(cache[a].at) or 0) > (tonumber(cache[b].at) or 0) end)
        for i = MAX_CACHE + 1, #keys do cache[keys[i]] = nil end
    end
    local okE, text = pcall(json.encode, cache)
    if not okE or type(text) ~= "string" then return end
    local p = file()
    local tmp = p .. ".tmp"
    pcall(fs.remove, tmp)
    pcall(utils.write_file, tmp, text)
    local ok, moved = pcall(fs.rename, tmp, p)
    if not ok or not moved then
        pcall(utils.write_file, p, text)
        pcall(fs.remove, tmp)
    end
end

local function norm(path)
    path = tostring(path or ""):gsub("^%s+", ""):gsub("%s+$", ""):gsub('^"', ""):gsub('"$', "")
    path = path:gsub("/", "\\"):gsub("^\\\\%?\\", "") -- \\?\C:\... -> C:\...
    path = path:gsub("(.)\\+", "%1\\")        -- "C:\\Windows" -> "C:\Windows" (a leading \\ is kept)
    path = path:gsub("\\+$", "")
    return path
end

-- never walk a drive, a network share, the Windows folder, Steam itself or a profile folder: a shortcut to a
-- system tool or a launcher would otherwise start a walk through hundreds of thousands of files
local TOP = { windows = true, ["windows.old"] = true, users = true, ["program files"] = true, ["program files (x86)"] = true,
    programdata = true, steamlibrary = true, ["$recycle.bin"] = true, xboxgames = true }
local HOME = { [""] = true, appdata = true, ["appdata\\local"] = true, ["appdata\\roaming"] = true, ["appdata\\locallow"] = true,
    ["appdata\\local\\programs"] = true, desktop = true, documents = true, downloads = true, videos = true, pictures = true,
    music = true, ["saved games"] = true }

local function isdir(p)
    local ok, v = pcall(fs.is_directory, p)
    return ok and v == true
end

local function refused(path)
    local p = path:lower()
    if #p < 4 or not p:match("^%a:\\") then return true end            -- "C:\", network shares, relative paths
    if p:match("\\%.%.?\\") or p:match("\\%.%.?$") then return true end -- "C:\Games\.." and the like
    local top = p:match("^%a:\\([^\\]+)$")
    if top and TOP[top] then return true end
    if p:match("^%a:\\windows\\") then return true end
    local rest = p:match("^%a:\\users\\[^\\]+(.*)$")
    if rest then
        rest = rest:gsub("^\\", "")
        if HOME[rest] or rest:match("^onedrive[^\\]*$") or rest:match("^onedrive[^\\]*\\[^\\]+$") then return true end
    end
    if p:match("\\steamapps$") or p:match("\\steamapps\\common$") then return true end
    local steam = norm(millennium.steam_path()):lower()
    if p == steam then return true end
    -- a Steam library folder (it holds a steamapps folder)
    if isdir(path .. "\\steamapps") then return true end
    return false
end

local function lwt(p)
    local ok, t = pcall(fs.last_write_time, p)
    return ok and tonumber(t) or nil
end

local function canon(p)
    local ok, c = pcall(fs.canonical, p)
    return ok and type(c) == "string" and norm(c):lower() or nil
end

--- A link or a directory junction (Windows reports a junction as an ordinary folder: its real path then differs
--- from where it sits). parent = the real path of the folder holding it, when known.
local function is_link(e, parent)
    if e.is_symlink then return true end
    if e.is_directory then
        local ok, v = pcall(fs.is_symlink, e.path)
        if ok and v == true then return true end
        if parent and e.name then
            local real = canon(e.path)
            return real ~= nil and real ~= parent .. "\\" .. tostring(e.name):lower()
        end
    end
    return false
end

--- What "unchanged" means: the folder's write time and those of its first-level folders.
local function signature(path)
    local t = lwt(path)
    if not t then return nil end
    local parts = { tostring(t) }
    local ok, entries = pcall(fs.list, path)
    if ok and type(entries) == "table" then
        for _, e in ipairs(entries) do
            if e.is_directory and not is_link(e) then parts[#parts + 1] = tostring(lwt(e.path) or 0) end
        end
    end
    return table.concat(parts, ",")
end

local function result(size, files, partial, state)
    return string.format('{"size":%d,"files":%d,"partial":%s,"state":"%s"}', size, files, tostring(partial), state)
end

-- Folders not measured for a while: refused ones, missing ones, and ones on a slow or sleeping drive (a network
-- drive can make every file call wait for seconds, and every feature shares this Lua state). key -> until (os.clock)
local skip = {}
local SLOW = 1.5        -- seconds: a single check or listing this slow marks the folder as slow
local SKIP_SLOW = 1800  -- ...and it is left alone for this long
local SKIP_OTHER = 600

--- The last size measured for a folder, if any, as a "done" answer (else "").
local function known(key)
    local hit = load()[key]
    return hit and result(tonumber(hit.size) or 0, tonumber(hit.files) or 0, hit.partial == true, "done") or ""
end

--- Leave a folder alone for a while. A slow drive keeps showing the last size known; a folder that is gone (or
--- now leads somewhere refused) forgets its size, so the stat goes away.
local function give_up(key, secs)
    local slow = secs == SKIP_SLOW
    skip[key] = { till = os.clock() + secs, slow = slow }
    if key == (job and job.key) then job = nil end
    if slow then return known(key) end
    local c = load()
    if c[key] then
        c[key] = nil
        save()
    end
    return ""
end

---@ffi
--- Size of a folder (non-Steam games). JSON {"size","files","partial","state"}; state "done" or "pending" (call
--- again: the walk goes on in steps), or "" when it is not a folder that is measured (a drive, Windows, Steam...).
--- force = measure again even if it looks unchanged.
---@param path string
---@param force boolean
---@return string
function dkMeasure(path, force)
    path = norm(path)
    if path == "" then return "" end
    local key = path:lower()
    local s = skip[key]
    if s and os.clock() < s.till then
        -- left alone for now: on a slow drive the last size known stays shown
        return s.slow and known(key) or ""
    end
    local t0 = os.clock()
    if refused(path) or not isdir(path) then
        return give_up(key, os.clock() - t0 > SLOW and SKIP_SLOW or SKIP_OTHER)
    end
    -- the real folder too: a short name (C:\PROGRA~2), a trailing dot or a link must not lead to a system folder
    local real = canon(path)
    if not real or refused(real) then return give_up(key, SKIP_OTHER) end
    local c = load()
    -- a walk left unfinished (nobody polls it any more) is dropped: it would hold its listing and later mix old counts
    if job and os.time() - (job.at or 0) > 60 then job = nil end
    -- force only starts a walk: a walk of this folder already going on is continued, never restarted
    if not (job and job.key == key) then
        local sig = signature(path)
        if not sig then return give_up(key, SKIP_OTHER) end
        local hit = c[key]
        if hit and not force and hit.sig == sig and os.time() - (tonumber(hit.at) or 0) < MAX_AGE then
            return result(tonumber(hit.size) or 0, tonumber(hit.files) or 0, hit.partial == true, "done")
        end
        -- a walk is needed: not on a drive this slow (a sleeping disk or a network drive)
        if os.clock() - t0 > SLOW then return give_up(key, SKIP_SLOW) end
        -- a new walk (one at a time: an unfinished walk of another folder is dropped)
        job = { key = key, path = path, sig = sig, pending = { path }, size = 0, files = 0, seen = 0 }
    end
    job.at = os.time()
    t0 = os.clock()
    local partial = false
    while true do
        -- the folder being counted: its listing is kept in the job, so even a folder with 100,000 files is
        -- counted over several calls
        if not job.entries then
            if #job.pending == 0 then break end
            local current = table.remove(job.pending)
            local tl = os.clock()
            local ok, entries = pcall(fs.list, current)
            if os.clock() - tl > SLOW then
                logger:warn("Size on Disk: " .. path .. " is on a slow drive, not measured for now")
                return give_up(key, SKIP_SLOW)
            end
            job.entries = (ok and type(entries) == "table") and entries or {}
            job.idx = 1
            job.real = canon(current)
        end
        local entries = job.entries
        while job.idx <= #entries do
            local e = entries[job.idx]
            job.idx = job.idx + 1
            local te = os.clock()
            job.seen = job.seen + 1
            -- links and junctions are skipped: nothing is counted twice and a loop is impossible
            if is_link(e, job.real) then -- luacheck: ignore
            elseif e.is_directory then
                job.pending[#job.pending + 1] = e.path
            elseif e.is_file then
                local n = tonumber(e.size)
                if n == nil then
                    local okS, s = pcall(fs.file_size, e.path)
                    n = okS and tonumber(s) or 0
                end
                job.size = job.size + n
                job.files = job.files + 1
            end
            local now = os.clock()
            if now - te > SLOW then
                logger:warn("Size on Disk: " .. path .. " is on a slow drive, not measured for now")
                return give_up(key, SKIP_SLOW)
            end
            if now - t0 > STEP then return result(job.size, job.files, false, "pending") end
        end
        job.entries = nil
        if job.seen > MAX_ENTRIES then
            partial = true
            break
        end
        if os.clock() - t0 > STEP then
            return result(job.size, job.files, false, "pending")
        end
    end
    c[key] = { size = job.size, files = job.files, sig = job.sig, at = os.time(), partial = partial }
    job = nil
    save()
    if partial then logger:warn("Size on Disk: very big folder, counting stopped early in " .. path) end
    return result(c[key].size, c[key].files, partial, "done")
end

---@ffi
--- Forget every measured folder size (Size on Disk settings: "Measure again").
---@return boolean
function dkForget()
    cache = {}
    job = nil
    skip = {}
    pcall(fs.remove, file())
    return true
end

return {}
