-- Which Steam account's files the features use. Several accounts can sign in to Steam on one PC, and what someone
-- typed or owns (notes, backlog, gifts, achievement points) belongs to one of them. Settings and looks are shared.
--
-- The account that already had files keeps them exactly where they are, in the feature's own folder: nothing is
-- moved. Every other account gets <folder>/accounts/<SteamID>/. Until the Steam window has said who is signed in,
-- M.dir answers nil and the features neither read nor write.
local millennium = require("millennium")
local fs         = require("fs")

local M = {}

local current = nil -- SteamID of the account in use
local owner = false -- this account owns the files that lie directly in the features' folders
local listeners = {}

--- Called when another account is in use from now on (drop what is remembered about the files).
function M.on_change(fn) listeners[#listeners + 1] = fn end

local function join_all(root, id) return fs.join(fs.join(root, "accounts"), id) end

--- The folder for this account's files inside a feature's folder (made when missing), nil while nobody is known.
function M.dir(root)
    if not current then return nil end
    local dir = join_all(root, current)
    -- (an account that already has its own folder here keeps it, whatever the data_owner file says now)
    local seen = false
    pcall(function() seen = fs.exists(dir) end)
    if owner and not seen then return root end
    pcall(fs.create_directories, dir)
    return dir
end

--- A feature's folder and those of every account in it (for tidying up).
function M.every(root)
    local all = { root }
    local ok, list = pcall(fs.list, fs.join(root, "accounts"))
    if ok and type(list) == "table" then
        for _, e in ipairs(list) do
            if tostring(e.name or ""):match("^7656119%d+$") then all[#all + 1] = join_all(root, e.name) end
        end
    end
    return all
end

--- Is this the account the older files belong to? The first one used after the update, and the same answer as for
--- the prices and the wishlist (their data_owner file). nil = can't tell right now.
local function owns(id)
    if type(dataRead) ~= "function" or type(dataWrite) ~= "function" then return nil end
    local text = dataRead("data_owner")
    if type(text) ~= "string" or text == "ERR" then return nil end
    local who = text:match('"id:(7656119%d+)"')
    if who then return who == id end
    -- can't be written down (full disk): still this account's for now, and asked again at the next start
    dataWrite("data_owner", '{"id":"id:' .. id .. '"}')
    return true
end

---@ffi
--- Use this account's files from now on. The id comes as "id:<SteamID>" (a bare number would be rounded).
--- false = not possible right now, ask again.
---@param who string
---@return boolean
function vkAccount(who)
    local id = tostring(who or ""):match("^id:(7656119%d+)$")
    if not id then return false end
    if id == current then return true end
    local mine = owns(id)
    if mine == nil then return false end
    current, owner = id, mine
    for _, fn in ipairs(listeners) do pcall(fn) end
    return true
end

return M
