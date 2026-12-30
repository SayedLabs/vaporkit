-- Who may call this backend. Millennium lets every script on a Steam store or community page call any global Lua
-- function of any plugin, so ours are not left lying there: once everything is loaded, a page only sees functions
-- that ask for a key first. Vaporkit's own window makes that key, keeps it in Steam's own storage (which web pages
-- can't read) and hands it over when Steam starts, before any web page is open.
local M = {}

local key
local closed = false

---@ffi
--- Vaporkit's own window says hello. The first key stays until Steam closes. "ok" = every call needs it from now on,
--- "other" = another key is in use, "open" = the functions could not be put behind a key: call them without one.
---@param k string
---@return string
function vkGuard(k)
    if not key and type(k) == "string" and #k >= 32 then key = k end
    if not closed then return "open" end
    return key and k == key and "ok" or "other"
end

--- Call when all modules are loaded. `before` = the names of the globals from before that. The modules keep the real
--- globals; whoever comes from outside (Millennium asks for a global by its name) gets a table of its own, with
--- vkGuard, our functions behind the key, and nothing else.
function M.close(before)
    local real = _G
    local open = { vkGuard = vkGuard }
    for name, fn in pairs(real) do
        if type(name) == "string" and type(fn) == "function" and not before[name] and name ~= "vkGuard" then
            open[name] = function(k, ...)
                if not key or k ~= key then error("vaporkit: locked", 0) end
                return fn(...)
            end
        end
    end
    setmetatable(open, {
        -- Millennium's own values (its texts and tables, never a function)
        __index = function(_, name)
            local v = real[name]
            if type(v) ~= "function" and (name == "package" or tostring(name):find("^MILLENNIUM_")) then return v end
        end,
    })
    setfenv(0, open)
    closed = true
end

return M
