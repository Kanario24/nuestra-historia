-- LocalScript de demostración (StarterPlayer > StarterPlayerScripts).
-- Teclas: 1 impacto · 2 tormenta de tajos · 3 agujero negro · 4 espíritu · 5 cinemática
local UIS = game:GetService("UserInputService")
local Lighting = game:GetService("Lighting")
local player = game:GetService("Players").LocalPlayer
local Kit = require(game:GetService("ReplicatedStorage"):WaitForChild("VfxKit"))
local P = Kit.Palettes
local busy = false

local function run(steps)
	busy = true
	Kit.play(steps, function()
		busy = false
	end)
end

local moves = {
	[Enum.KeyCode.One] = function(char, root)
		run({ { 0, function()
			Kit.impact(root.Position + root.CFrame.LookVector * 6, P.fuego, 1.2, { char })
		end }, { 0.6, function() end } })
	end,
	[Enum.KeyCode.Two] = function(char, root)
		local c = root.Position + root.CFrame.LookVector * 7
		local restore = Kit.darken(0.15)
		run({
			{ 0.15, function() Kit.slashStorm(c, P.carmesi, 12, 0.55) end },
			{ 1.05, function() Kit.impact(c, P.carmesi, 1, { char }) end },
			{ 1.3, function() restore(0.5) end },
		})
	end,
	[Enum.KeyCode.Three] = function(char, root)
		local c = root.Position + root.CFrame.LookVector * 14 + Vector3.new(0, 14, 0)
		local restore = Kit.darken(0.3, 0.25)
		run({
			{ 0, function() Kit.blackHole(c, P.vacio, 5, 1.5) end },
			{ 0.2, function() Kit.rocks(root.Position - Vector3.new(0, 3, 0), 18, 1.3) end },
			{ 1.6, function() Kit.impact(c, P.vacio, 1.6, { char }) end }, -- implosión y ENTONCES explosión
			{ 2.0, function() restore(0.6) end },
		})
	end,
	[Enum.KeyCode.Four] = function(char, root)
		run({
			{ 0, function() Kit.spirit(char, P.espiritu, 2.2, nil, 1.3) end },
			{ 0.1, function() Kit.burst(root.Position, P.espiritu, { dir = Vector3.yAxis, cone = 0.25, count = 18, length = 26 }) end },
			{ 0.8, function() Kit.impact(root.Position + root.CFrame.LookVector * 9, P.espiritu, 1.4, { char }) end },
			{ 1.5, function() end },
		})
	end,
	[Enum.KeyCode.Five] = function(char, root)
		busy = true
		local cf = root.CFrame
		local clock, ambient = Lighting.ClockTime, Lighting.OutdoorAmbient
		local function look(ox, oy, oz, tx, ty, tz)
			return CFrame.lookAt((cf * CFrame.new(ox, oy, oz)).Position, (cf * CFrame.new(tx, ty, tz)).Position)
		end
		root.Anchored = true
		Kit.play({
			{ 0.5, function() Kit.slash(cf * CFrame.new(0, 6, -8) * CFrame.Angles(0, 0, 0.6), P.vacio, { radius = 30, arc = 120, width = 3, hold = 1 }) end },
			{ 0.7, function()
				Kit.shatterSky(cf.Position, Color3.fromRGB(110, 170, 255), function()
					Lighting.ClockTime, Lighting.OutdoorAmbient = 0, Color3.fromRGB(50, 60, 110)
				end)
			end },
			{ 3.2, function() Kit.impact((cf * CFrame.new(0, 2, -12)).Position, P.fuego, 2, { char }) end },
		})
		Kit.cutscene({
			{ t = 0, from = look(-6, 2, 10, 0, 2, -10), to = look(-5, 1, 8, 0, 4, -10), dur = 0.9, fov = 55 },
			{ t = 0.9, from = look(0, 1, 16, 0, 12, -20), to = look(0, 2, 26, 0, 18, -20), dur = 1.9, fov = 75 },
			{ t = 2.8, from = look(3, 1, -5, 0, 1.5, 0), to = look(2.5, 1, -4, 0, 1.5, 0), dur = 0.35, fov = 35 },
			{ t = 3.15, from = look(12, 4, 14, 0, 3, -12), to = look(14, 5, 17, 0, 3, -12), dur = 1.8, fov = 65 },
		}, function()
			root.Anchored = false
			Lighting.ClockTime, Lighting.OutdoorAmbient = clock, ambient
			busy = false
		end)
	end,
}

UIS.InputBegan:Connect(function(input, typing)
	local move = moves[input.KeyCode]
	local char = player.Character
	local root = char and char:FindFirstChild("HumanoidRootPart")
	if move and root and not typing and not busy then
		move(char, root)
	end
end)
