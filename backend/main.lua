-- Vaporkit backend: small file storage and a few public web requests for every feature.
-- Each module only defines functions; nothing runs until the Steam window asks for it.
local logger     = require("logger")
local millennium = require("millennium")

for _, name in ipairs({ "suite", "prices", "account", "ratings", "gifts", "backlog", "ach", "cleaner", "notes", "playtime", "grids", "presets", "disk", "players", "tweaks", "update" }) do
    local ok, err = pcall(require, name)
    if not ok then logger:error("Vaporkit: module " .. name .. " failed to load: " .. tostring(err)) end
end

local function on_load()
    -- Ready first, so nothing here can ever hold Steam up.
    millennium.ready()
    -- collect a little sooner: big strings (notes, history files) don't pile up
    collectgarbage("setpause", 120)
    -- one-time tidy-up of what older versions left behind (old config keys, old troubleshooting copies)
    local okg, g = pcall(require, "gifts")
    if okg and type(g) == "table" and g.cleanup_old_config then pcall(g.cleanup_old_config) end
    logger:info("Vaporkit loaded (Millennium " .. millennium.version() .. ")")
end

local function on_unload()
    logger:info("Vaporkit unloaded")
end

return {
    on_load = on_load,
    on_unload = on_unload,
}
