--!nonstrict
-- VfxKit: ModuleScript de VFX de combate y cinemáticas, sin subir ningún asset.
-- Colócalo en ReplicatedStorage. Úsalo SOLO desde LocalScripts (cámara y luces son del cliente).
-- Para multijugador: el servidor valida el golpe y avisa con un RemoteEvent; cada cliente pinta el efecto.
local TweenService = game:GetService("TweenService")
local RunService = game:GetService("RunService")
local Lighting = game:GetService("Lighting")
local Debris = game:GetService("Debris")

local Kit = {}
local rng = Random.new()

Kit.Palettes = {
	fuego = { core = Color3.fromRGB(255, 245, 200), main = Color3.fromRGB(255, 120, 20), accent = Color3.fromRGB(230, 20, 160), dark = Color3.fromRGB(60, 10, 5) },
	carmesi = { core = Color3.fromRGB(255, 235, 240), main = Color3.fromRGB(255, 60, 110), accent = Color3.fromRGB(170, 10, 50), dark = Color3.fromRGB(40, 0, 15) },
	vacio = { core = Color3.fromRGB(255, 240, 200), main = Color3.fromRGB(110, 40, 255), accent = Color3.fromRGB(255, 130, 20), dark = Color3.fromRGB(10, 0, 30) },
	espiritu = { core = Color3.fromRGB(235, 250, 255), main = Color3.fromRGB(40, 110, 255), accent = Color3.fromRGB(255, 70, 20), dark = Color3.fromRGB(5, 10, 60) },
	viento = { core = Color3.fromRGB(230, 255, 245), main = Color3.fromRGB(40, 255, 160), accent = Color3.fromRGB(0, 170, 130), dark = Color3.fromRGB(0, 40, 30) },
}

local function folder()
	local f = workspace:FindFirstChild("VfxKit")
	if not f then
		f = Instance.new("Folder")
		f.Name = "VfxKit"
		f.Parent = workspace
	end
	return f
end

local function part(props)
	local p = Instance.new("Part")
	p.Anchored, p.CanCollide, p.CanQuery, p.CanTouch, p.CastShadow = true, false, false, false, false
	p.Material = Enum.Material.Neon
	p.TopSurface, p.BottomSurface = Enum.SurfaceType.Smooth, Enum.SurfaceType.Smooth
	for k, v in pairs(props) do
		(p :: any)[k] = v
	end
	p.Parent = folder()
	return p
end

local function tween(o, t, goal, style, dir, delay)
	local tw = TweenService:Create(o, TweenInfo.new(t, style or Enum.EasingStyle.Quad, dir or Enum.EasingDirection.Out, 0, false, delay or 0), goal)
	tw:Play()
	return tw
end

local function unit()
	return rng:NextUnitVector()
end

---------------------------------------------------------------- línea de tiempo
-- Kit.play({ {0, fn}, {0.35, fn}, ... }) lanza cada función en su segundo exacto.
-- Devuelve cancel(). Escribe TODA la secuencia aquí: nada de task.wait sueltos que se acumulan.
function Kit.play(steps, onDone)
	table.sort(steps, function(a, b)
		return a[1] < b[1]
	end)
	local t, i = 0, 1
	local conn
	conn = RunService.Heartbeat:Connect(function(dt)
		t += dt
		while steps[i] and steps[i][1] <= t do
			task.spawn(steps[i][2])
			i += 1
		end
		if not steps[i] then
			conn:Disconnect()
			if onDone then
				task.spawn(onDone)
			end
		end
	end)
	return function()
		conn:Disconnect()
	end
end

---------------------------------------------------------------- cámara y pantalla
local trauma, shakeOn = 0, false
-- Sacudida por "trauma" (0-1): se suma, se eleva al cuadrado y decae sola.
function Kit.shake(amount)
	trauma = math.min(1, trauma + amount)
	if shakeOn then
		return
	end
	shakeOn = true
	RunService:BindToRenderStep("VfxKitShake", Enum.RenderPriority.Camera.Value + 1, function(dt)
		trauma = math.max(0, trauma - dt * 1.6)
		local s, t = trauma * trauma, os.clock() * 22
		local cam = workspace.CurrentCamera
		cam.CFrame *= CFrame.new(math.noise(t, 1) * s * 1.6, math.noise(t, 2) * s * 1.6, 0)
			* CFrame.Angles(0, 0, math.noise(t, 3) * s * 0.12)
		if trauma <= 0 then
			RunService:UnbindFromRenderStep("VfxKitShake")
			shakeOn = false
		end
	end)
end

-- Golpe de FOV: abre de golpe y vuelve suave.
function Kit.punch(delta, back)
	local cam = workspace.CurrentCamera
	local base = cam:GetAttribute("VfxBaseFov") or cam.FieldOfView
	cam:SetAttribute("VfxBaseFov", base)
	cam.FieldOfView = base + delta
	tween(cam, back or 0.35, { FieldOfView = base }, Enum.EasingStyle.Quint)
	task.delay(back or 0.35, function()
		cam:SetAttribute("VfxBaseFov", nil)
	end)
end

-- Fotograma de impacto: 2-4 fotogramas en blanco y negro quemado con el personaje en silueta.
function Kit.impactFrame(character, dur)
	dur = dur or 0.07
	local cc = Instance.new("ColorCorrectionEffect")
	cc.Saturation, cc.Contrast, cc.Brightness = -1, 1.5, 0.15
	cc.Parent = Lighting
	Debris:AddItem(cc, dur)
	if character then
		local h = Instance.new("Highlight")
		h.FillColor, h.OutlineColor, h.FillTransparency = Color3.new(0, 0, 0), Color3.new(1, 1, 1), 0
		h.Adornee, h.Parent = character, character
		Debris:AddItem(h, dur)
	end
end

function Kit.flash(color, strength, dur)
	local cc = Instance.new("ColorCorrectionEffect")
	cc.TintColor, cc.Brightness = color:Lerp(Color3.new(1, 1, 1), 0.5), strength or 0.6
	cc.Parent = Lighting
	tween(cc, dur or 0.3, { Brightness = 0, TintColor = Color3.new(1, 1, 1) })
	Debris:AddItem(cc, (dur or 0.3) + 0.1)
end

-- Congela las animaciones un instante: es lo que da PESO al golpe.
function Kit.hitstop(characters, dur)
	for _, c in ipairs(characters) do
		local hum = c:FindFirstChildOfClass("Humanoid")
		local animator = hum and hum:FindFirstChildOfClass("Animator")
		if animator then
			for _, tr in ipairs(animator:GetPlayingAnimationTracks()) do
				local sp = tr.Speed
				tr:AdjustSpeed(0.02)
				task.delay(dur or 0.09, function()
					tr:AdjustSpeed(sp)
				end)
			end
		end
	end
end

-- Oscurece el mundo para que el neón destaque. Devuelve restore().
function Kit.darken(dur, amount)
	local cc = Instance.new("ColorCorrectionEffect")
	cc.Name = "VfxDark"
	cc.Parent = Lighting
	tween(cc, dur or 0.25, { Brightness = -(amount or 0.18), Saturation = 0.15, Contrast = 0.2 })
	return function(t)
		tween(cc, t or 0.5, { Brightness = 0, Saturation = 0, Contrast = 0 })
		Debris:AddItem(cc, (t or 0.5) + 0.1)
	end
end

---------------------------------------------------------------- formas
-- Púas radiales afiladas: el lenguaje principal de los impactos anime.
-- opts: count, length, width, dur, cone (0-1, 1 = esfera), dir (Vector3)
function Kit.burst(pos, pal, opts)
	opts = opts or {}
	local len, dur = opts.length or 22, opts.dur or 0.4
	for i = 1, opts.count or 34 do
		local d = unit()
		if opts.dir then
			d = (opts.dir.Unit + d * (opts.cone or 0.5)).Unit
		end
		local L = len * rng:NextNumber(0.45, 1.15)
		local W = (opts.width or 1.1) * rng:NextNumber(0.4, 1.2)
		local col = i % 4 == 0 and pal.dark or i % 3 == 0 and pal.accent or i % 2 == 0 and pal.main or pal.core
		local look = CFrame.lookAt(pos, pos + d)
		local p = part({ Color = col, Size = Vector3.new(W, W, L * 0.25), CFrame = look * CFrame.new(0, 0, -L * 0.12) })
		local m = Instance.new("SpecialMesh") -- esfera estirada = púa con punta
		m.MeshType, m.Parent = Enum.MeshType.Sphere, p
		-- sale MUY rápido (15 % del tiempo) y luego se afila hasta desaparecer
		tween(p, dur * 0.15, { Size = Vector3.new(W, W, L), CFrame = look * CFrame.new(0, 0, -L * 0.55) }, Enum.EasingStyle.Quint)
		task.delay(dur * 0.15, function() -- (dos tweens a la vez sobre la misma propiedad se pisan)
			tween(p, dur * 0.85, { Size = Vector3.new(0.02, 0.02, L * 0.7), CFrame = look * CFrame.new(0, 0, -L * 1.05) },
				Enum.EasingStyle.Quad, Enum.EasingDirection.In)
		end)
		Debris:AddItem(p, dur + 0.1)
	end
	local light = part({ Transparency = 1, Size = Vector3.one, CFrame = CFrame.new(pos) })
	local pl = Instance.new("PointLight")
	pl.Color, pl.Range, pl.Brightness, pl.Parent = pal.main, 40, 12, light
	tween(pl, dur, { Brightness = 0 })
	Debris:AddItem(light, dur + 0.1)
end

-- Tajo en arco: segmentos cuyo ancho sigue un seno (puntas finas, centro grueso).
-- cf: centro y orientación (el arco vive en el plano XZ de cf). hold = tiempo que queda "flotando".
function Kit.slash(cf, pal, opts)
	opts = opts or {}
	local r, arc, n = opts.radius or 9, math.rad(opts.arc or 150), opts.segments or 26
	local w, hold, draw = opts.width or 0.7, opts.hold or 0.12, opts.draw or 0.06
	for layer = 1, 2 do -- 1: núcleo blanco, 2: halo de color algo mayor
		local k = layer == 1 and 1 or 2.1
		for i = 0, n - 1 do
			local u = (i + 0.5) / n
			local a = (u - 0.5) * arc
			local th = math.max(0.03, w * k * math.sin(math.pi * u))
			local c = cf * CFrame.Angles(0, a, 0) * CFrame.new(0, 0, -r)
			local p = part({
				Color = layer == 1 and pal.core or pal.main,
				Transparency = 1,
				Size = Vector3.new(r * arc / n * 1.15, th * 0.25, th),
				CFrame = c,
			})
			local on = u * draw -- se dibuja de punta a punta
			task.delay(on, function()
				p.Transparency = layer == 1 and 0 or 0.55
				tween(p, 0.22, { Size = Vector3.new(p.Size.X, 0.02, 0.02), Transparency = 1 },
					Enum.EasingStyle.Quad, Enum.EasingDirection.In, hold)
			end)
			Debris:AddItem(p, on + hold + 0.35)
		end
	end
end

-- Lluvia de tajos que se ACUMULAN y revientan todos a la vez (dura `dur`).
function Kit.slashStorm(center, pal, count, dur, opts)
	opts = opts or {}
	count, dur = count or 10, dur or 0.6
	for i = 1, count do
		local at = dur * (i - 1) / count
		task.delay(at, function()
			local cf = CFrame.new(center + unit() * 1.5)
				* CFrame.Angles(rng:NextNumber(-0.7, 0.7), rng:NextNumber(0, math.pi * 2), rng:NextNumber(-1.2, 1.2))
			Kit.slash(cf, pal, { radius = rng:NextNumber(10, 16), arc = 95, width = 0.4, hold = dur - at + (opts.linger or 0.35) })
			Kit.shake(0.08)
		end)
	end
end

-- Onda expansiva plana.
function Kit.ring(pos, pal, opts)
	opts = opts or {}
	local n, r1, dur = opts.segments or 36, opts.radius or 24, opts.dur or 0.45
	for i = 0, n - 1 do
		local rot = CFrame.new(pos) * (opts.tilt or CFrame.new()) * CFrame.Angles(0, math.pi * 2 * i / n, 0)
		local p = part({ Color = i % 3 == 0 and pal.core or pal.main, Size = Vector3.new(0.6, 0.25, 0.9), CFrame = rot * CFrame.new(0, 0, -1.5) })
		tween(p, dur, { CFrame = rot * CFrame.new(0, 0, -r1), Size = Vector3.new(2 * math.pi * r1 / n * 1.1, 0.03, 0.05), Transparency = 0.4 },
			Enum.EasingStyle.Quint)
		Debris:AddItem(p, dur)
	end
end

-- Humo que se queda DESPUÉS del golpe: la capa lenta que hace creíble lo rápido.
function Kit.smoke(pos, pal, count, spread)
	local a = part({ Transparency = 1, Size = Vector3.new(spread or 8, 1, spread or 8), CFrame = CFrame.new(pos) })
	local e = Instance.new("ParticleEmitter")
	e.Texture = "rbxasset://textures/particles/smoke_main.dds"
	e.Color = ColorSequence.new(pal.main:Lerp(Color3.new(0.2, 0.2, 0.2), 0.45), Color3.new(0.12, 0.12, 0.12))
	e.LightEmission, e.Drag = 0.15, 4
	e.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 2), NumberSequenceKeypoint.new(1, 8) })
	e.Transparency = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.35), NumberSequenceKeypoint.new(1, 1) })
	e.Lifetime, e.Speed = NumberRange.new(0.8, 1.8), NumberRange.new(8, 22)
	e.SpreadAngle, e.RotSpeed = Vector2.new(180, 20), NumberRange.new(-60, 60)
	e.Rotation, e.Enabled = NumberRange.new(0, 360), false
	e.Parent = a
	e:Emit(count or 35)
	Debris:AddItem(a, 2.2)
end

-- Trozos de suelo. float = segundos flotando antes de caer (0 = salen despedidos).
function Kit.rocks(pos, count, float)
	for _ = 1, count or 14 do
		local s = rng:NextNumber(0.4, 1.6)
		local p = part({
			Material = Enum.Material.Slate, Color = Color3.fromRGB(70, 72, 85),
			Size = Vector3.new(s, s * 0.6, s * 0.8),
			CFrame = CFrame.new(pos + Vector3.new(rng:NextNumber(-8, 8), 0.3, rng:NextNumber(-8, 8))) * CFrame.Angles(rng:NextNumber(0, 6), rng:NextNumber(0, 6), 0),
		})
		if float and float > 0 then
			tween(p, float, { CFrame = p.CFrame * CFrame.Angles(2, 3, 1) + Vector3.new(0, rng:NextNumber(3, 9), 0) }, Enum.EasingStyle.Sine)
		end
		task.delay(float or 0, function()
			p.Anchored = false
			p.AssemblyLinearVelocity = (p.Position - pos).Unit * rng:NextNumber(20, 50) + Vector3.new(0, rng:NextNumber(20, 45), 0)
			p.AssemblyAngularVelocity = unit() * 15
			tween(p, 0.5, { Transparency = 1 }, nil, nil, 1)
		end)
		Debris:AddItem(p, (float or 0) + 1.7)
	end
end

-- Doble gigante de energía detrás del personaje (avatar espiritual). Devuelve el modelo.
function Kit.spirit(character, pal, scale, offset, dur)
	character.Archivable = true
	local clone = character:Clone()
	for _, d in ipairs(clone:GetDescendants()) do
		if d:IsA("LuaSourceContainer") or d:IsA("Decal") or d:IsA("Clothing") or d:IsA("ShirtGraphic") then
			d:Destroy()
		elseif d:IsA("BasePart") then
			d.Anchored, d.CanCollide, d.CanQuery, d.CanTouch, d.CastShadow = true, false, false, false, false
			d.Material, d.Color = Enum.Material.ForceField, pal.main
			if d.Name == "HumanoidRootPart" then
				d.Transparency = 1
			end
		end
	end
	local hum = clone:FindFirstChildOfClass("Humanoid")
	if hum then
		hum.DisplayDistanceType = Enum.HumanoidDisplayDistanceType.None -- sin nombre flotante
	end
	clone:ScaleTo(scale or 2.2)
	clone:PivotTo(character:GetPivot() * (offset or CFrame.new(0, 4, 4)))
	local h = Instance.new("Highlight")
	h.FillColor, h.FillTransparency, h.OutlineColor = pal.main, 0.45, pal.core
	h.DepthMode, h.Parent = Enum.HighlightDepthMode.Occluded, clone
	clone.Parent = folder()
	task.delay(dur or 1, function()
		tween(h, 0.3, { FillTransparency = 1, OutlineTransparency = 1 })
		for _, d in ipairs(clone:GetDescendants()) do
			if d:IsA("BasePart") then
				tween(d, 0.3, { Transparency = 1 })
			end
		end
		Debris:AddItem(clone, 0.35)
	end)
	return clone
end

-- Agujero negro: núcleo negro + borde + disco + estelas en espiral. Implosiona en `dur`.
function Kit.blackHole(pos, pal, radius, dur)
	radius, dur = radius or 5, dur or 1.4
	local grow = 0.35
	local core = part({ Shape = Enum.PartType.Ball, Material = Enum.Material.SmoothPlastic, Color = Color3.new(0, 0, 0), Size = Vector3.one * 0.2, CFrame = CFrame.new(pos) })
	local rim = part({ Shape = Enum.PartType.Ball, Color = pal.accent, Transparency = 0.75, Size = Vector3.one * 0.2, CFrame = CFrame.new(pos) })
	tween(core, grow, { Size = Vector3.one * radius * 2 }, Enum.EasingStyle.Back)
	tween(rim, grow, { Size = Vector3.one * radius * 2.15 }, Enum.EasingStyle.Back)
	local disc = part({ Color = pal.core, Size = Vector3.new(0.1, 0.1, 0.1), CFrame = CFrame.new(pos) })
	local dm = Instance.new("SpecialMesh")
	dm.MeshType, dm.Parent = Enum.MeshType.Sphere, disc
	tween(disc, grow, { Size = Vector3.new(radius * 6.5, 0.25, radius * 6.5) }, Enum.EasingStyle.Back)
	local arms = {}
	for i = 1, 16 do
		local p = part({ Transparency = 1, Size = Vector3.one * 0.2, CFrame = CFrame.new(pos) })
		local a0, a1 = Instance.new("Attachment"), Instance.new("Attachment")
		a0.Position, a1.Position = Vector3.new(0, 0.35, 0), Vector3.new(0, -0.35, 0)
		a0.Parent, a1.Parent = p, p
		local tr = Instance.new("Trail")
		tr.Attachment0, tr.Attachment1, tr.Lifetime, tr.FaceCamera, tr.LightEmission = a0, a1, 0.35, true, 1
		tr.Color = ColorSequence.new(i % 3 == 0 and pal.accent or pal.main)
		tr.WidthScale = NumberSequence.new(1, 0)
		tr.Parent = p
		arms[i] = { p = p, a = i / 16 * math.pi * 2, tilt = rng:NextNumber(-0.35, 0.35), o = rng:NextNumber() }
	end
	local t = 0
	local conn
	conn = RunService.Heartbeat:Connect(function(dt)
		t += dt
		for _, m in ipairs(arms) do
			local u = (t * 1.3 + m.o) % 1 -- 0 lejos, 1 tragado
			m.a += dt * (3 + 9 * u)
			local r = radius * (3.4 - 2.4 * u)
			m.p.Position = pos + Vector3.new(math.cos(m.a) * r, math.sin(m.a) * r, m.tilt * r)
			local tr = m.p:FindFirstChildOfClass("Trail")
			if tr then
				tr.Enabled = u > 0.06 -- corta la estela al reaparecer lejos
			end
		end
		if t >= dur then
			conn:Disconnect()
			for _, m in ipairs(arms) do
				m.p:Destroy()
			end
			for _, p in ipairs({ core, rim, disc }) do
				tween(p, 0.08, { Size = Vector3.one * 0.05 }, Enum.EasingStyle.Quad, Enum.EasingDirection.In)
				Debris:AddItem(p, 0.1)
			end
		end
	end)
end

-- El cielo se rompe como cristal: cúpula de placas alrededor de la cámara que cae hacia fuera.
-- onReveal() se llama cuando las placas ya tapan el cielo: cambia ahí el Sky / la hora.
function Kit.shatterSky(center, color, onReveal, opts)
	opts = opts or {}
	local R, n = opts.radius or 220, opts.count or 260
	local shards = {}
	for i = 1, n do -- espiral de Fibonacci en la semiesfera superior
		local y = (i - 0.5) / n
		local r, a = math.sqrt(1 - y * y), i * 2.399963
		local d = Vector3.new(math.cos(a) * r, y, math.sin(a) * r)
		local s = R * math.sqrt(2 * math.pi / n) * rng:NextNumber(1.05, 1.4)
		local p = Instance.new("WedgePart")
		p.Anchored, p.CanCollide, p.CanQuery, p.CanTouch, p.CastShadow = true, false, false, false, false
		p.Material, p.Reflectance = Enum.Material.Glass, 0.15
		p.Color = color:Lerp(Color3.new(1, 1, 1), rng:NextNumber(0, 0.45))
		p.Transparency = 1
		p.Size = Vector3.new(0.5, s, s)
		p.CFrame = CFrame.lookAt(center + d * R, center) * CFrame.Angles(0, math.pi / 2, 0) * CFrame.Angles(rng:NextNumber(0, 6.28), 0, 0)
		p.Parent = folder()
		tween(p, opts.crack or 0.35, { Transparency = 0.1 }, nil, nil, (1 - y) * 0.25)
		shards[i] = { p = p, d = d }
	end
	task.delay((opts.crack or 0.35) + 0.3, function()
		if onReveal then
			onReveal()
		end
		Kit.shake(0.6)
		for _, s in ipairs(shards) do
			local t = rng:NextNumber(0.9, 1.8)
			tween(s.p, t, {
				CFrame = (s.p.CFrame + s.d * 60 + Vector3.new(0, -rng:NextNumber(80, 220), 0)) * CFrame.Angles(rng:NextNumber(-4, 4), rng:NextNumber(-4, 4), 0),
				Size = s.p.Size * 0.3, Transparency = 1,
			}, Enum.EasingStyle.Quad, Enum.EasingDirection.In)
			Debris:AddItem(s.p, t + 0.1)
		end
	end)
end

---------------------------------------------------------------- cinemática
-- shots = { { t = 0, from = CFrame, to = CFrame, dur = 1.2, fov = 50, style = Enum.EasingStyle.Sine }, ... }
-- `t` absoluto. Los cortes son secos; el movimiento va DENTRO de cada plano. Devuelve cancel().
function Kit.cutscene(shots, onDone)
	local cam = workspace.CurrentCamera
	local oldType, oldFov = cam.CameraType, cam.FieldOfView
	cam.CameraType = Enum.CameraType.Scriptable
	local t, done = 0, false
	local last = shots[#shots]
	local total = last.t + last.dur
	local function finish()
		if done then
			return
		end
		done = true
		RunService:UnbindFromRenderStep("VfxKitCutscene")
		cam.CameraType, cam.FieldOfView = oldType, oldFov
		if onDone then
			task.spawn(onDone)
		end
	end
	-- prioridad Camera: así Kit.shake (Camera + 1) se suma encima
	RunService:BindToRenderStep("VfxKitCutscene", Enum.RenderPriority.Camera.Value, function(dt)
		t += dt
		if t >= total then
			finish()
			return
		end
		local s = shots[1]
		for _, q in ipairs(shots) do
			if q.t <= t then
				s = q
			end
		end
		local u = math.clamp((t - s.t) / s.dur, 0, 1)
		u = TweenService:GetValue(u, s.style or Enum.EasingStyle.Sine, Enum.EasingDirection.InOut)
		cam.CFrame = s.from:Lerp(s.to or s.from, u)
		cam.FieldOfView = s.fov or 55
	end)
	return finish
end

---------------------------------------------------------------- golpe completo
-- Receta de impacto ya equilibrada: úsala como base y cambia paleta/tamaño.
function Kit.impact(pos, pal, size, characters)
	size = size or 1
	local who = characters and characters[1]
	Kit.impactFrame(who, 0.06)
	Kit.hitstop(characters or {}, 0.09 * size)
	Kit.play({
		{ 0, function()
			Kit.burst(pos, pal, { length = 22 * size, count = math.floor(34 * size) })
			Kit.flash(pal.core, 0.5, 0.25)
			Kit.shake(0.55 * size)
			Kit.punch(10 * size)
		end },
		{ 0.05, function()
			Kit.ring(pos, pal, { radius = 24 * size })
			Kit.rocks(pos, math.floor(12 * size))
		end },
		{ 0.1, function()
			Kit.smoke(pos, pal, math.floor(35 * size), 8 * size)
		end },
	})
end

return Kit
