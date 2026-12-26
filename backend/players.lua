-- Player Count: how many people play a game right now, from Valve's public Steam Web API (no key needed).
-- Asked only for the game page that is open, at most once per refresh interval (the page keeps the number).
local http   = require("http")
local logger = require("logger")

local URL = "https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid="

---@ffi
--- Players in a game right now. JSON: {"n":123}, {"n":-1} when Steam has no count for this app, or "" on a network error.
---@param appid number
---@return string
function plCount(appid)
    appid = tonumber(appid)
    if not appid or appid < 1 or appid >= 2147483648 or appid ~= math.floor(appid) then return '{"n":-1}' end
    local ok, res, err = pcall(http.request, URL .. string.format("%d", appid), {
        method = "GET",
        headers = { ["Accept"] = "application/json", ["Accept-Encoding"] = "identity" },
        timeout = 3,
        follow_redirects = true,
        user_agent = "Vaporkit-Millennium/1.1",
    })
    if not ok or not res then
        logger:warn("Player Count: request failed for " .. appid .. ": " .. tostring(ok and err or res))
        return ""
    end
    local body = tostring(res.body or "")
    -- {"response":{"player_count":123,"result":1}}; result 42 = no such app / no stats
    local n = tonumber(body:match('"player_count"%s*:%s*(%d+)'))
    local result = tonumber(body:match('"result"%s*:%s*(%d+)'))
    if res.status == 200 and n and result == 1 then return string.format('{"n":%d}', n) end
    if res.status == 404 or (res.status == 200 and result and result ~= 1) then return '{"n":-1}' end
    logger:warn("Player Count: status " .. tostring(res.status) .. " for " .. appid)
    return ""
end

return {}
