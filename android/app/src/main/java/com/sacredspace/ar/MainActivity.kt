package com.sacredspace.ar

import android.content.Context
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.MotionEvent
import android.view.View
import android.widget.Button
import android.widget.FrameLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.google.android.filament.LightManager
import com.google.ar.core.Config
import com.google.ar.core.Plane
import com.google.ar.core.TrackingState
import io.github.sceneview.ar.ARSceneView
import io.github.sceneview.ar.node.AnchorNode
import io.github.sceneview.math.Position
import io.github.sceneview.math.Rotation
import io.github.sceneview.math.Scale
import io.github.sceneview.math.Size
import io.github.sceneview.node.CubeNode
import io.github.sceneview.node.CylinderNode
import io.github.sceneview.node.LightNode
import io.github.sceneview.node.ModelNode
import io.github.sceneview.node.Node
import io.github.sceneview.node.SphereNode
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

class MainActivity : AppCompatActivity() {

    private lateinit var arSceneView: ARSceneView
    private lateinit var store: SadhanaStore
    private val audio = SacredAudio()
    private val mainHandler = Handler(Looper.getMainLooper())

    // HUD Views
    private lateinit var darshanHud: FrameLayout
    private lateinit var japaHud: FrameLayout
    private lateinit var tvPlacementHint: TextView
    private lateinit var btnModeDarshan: Button
    private lateinit var btnModeJapa: Button
    private lateinit var btnTanpura: Button
    private lateinit var btnSound: Button
    private lateinit var btnOfferAarti: Button
    private lateinit var tvBeadCount: TextView
    private lateinit var tvRoundCount: TextView
    private lateinit var tvDirection: TextView
    private lateinit var tvStats: TextView
    private lateinit var tvTapHint: TextView
    private lateinit var tvToast: TextView

    // AR Scene State
    private var currentMode = "darshan"
    private var anchorNode: AnchorNode? = null
    private var altarRoot: Node? = null

    // Aarti Diya State
    private var aartiActive = false
    private var diyaNode: Node? = null
    private var diyaLight: LightNode? = null
    private var aartiAngle = 0f

    // Pushpanjali Petals
    private data class Petal(
        val node: CubeNode,
        var x: Float,
        var y: Float,
        var z: Float,
        var vy: Float,
        val phase: Float,
        var settled: Boolean = false,
        var age: Float = 0f
    )
    private val petals = mutableListOf<Petal>()

    // Mode B: Japa Mala suspended in AR camera coordinate frame
    private var malaContainer: Node? = null
    private val malaBeads = mutableListOf<SphereNode>()
    private var sumeruNode: Node? = null
    private lateinit var tulsiMaterial: com.google.android.filament.MaterialInstance
    private lateinit var activeGoldMaterial: com.google.android.filament.MaterialInstance
    private var highlightedBeadIndex = -1

    private var elapsedSec = 0f
    private var lastFrameNs = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        store = SadhanaStore(this)
        bindViews()
        setupARScene()
        setupHUDListeners()
        syncJapaHUD()
        syncAudioUI()
    }

    private fun bindViews() {
        arSceneView = findViewById(R.id.arSceneView)
        darshanHud = findViewById(R.id.darshanHud)
        japaHud = findViewById(R.id.japaHud)
        tvPlacementHint = findViewById(R.id.tvPlacementHint)
        btnModeDarshan = findViewById(R.id.btnModeDarshan)
        btnModeJapa = findViewById(R.id.btnModeJapa)
        btnTanpura = findViewById(R.id.btnTanpura)
        btnSound = findViewById(R.id.btnSound)
        btnOfferAarti = findViewById(R.id.btnOfferAarti)
        tvBeadCount = findViewById(R.id.tvBeadCount)
        tvRoundCount = findViewById(R.id.tvRoundCount)
        tvDirection = findViewById(R.id.tvDirection)
        tvStats = findViewById(R.id.tvStats)
        tvTapHint = findViewById(R.id.tvTapHint)
        tvToast = findViewById(R.id.tvToast)
    }

    private fun setupARScene() {
        arSceneView.lifecycle = lifecycle
        arSceneView.planeRenderer.isEnabled = true

        arSceneView.configureSession { _, config ->
            config.depthMode = Config.DepthMode.AUTOMATIC
            config.instantPlacementMode = Config.InstantPlacementMode.LOCAL_Y_UP
            config.lightEstimationMode = Config.LightEstimationMode.ENVIRONMENTAL_HDR
            config.planeFindingMode = Config.PlaneFindingMode.HORIZONTAL
        }

        // Build eye-level Japa Mala attached gently to the camera frame
        buildJapaMalaNode()

        // Tap plane to anchor Radha Krishna Altar using real Google ARCore hitTest
        arSceneView.setOnTouchListener { _, event ->
            if (currentMode != "darshan" || anchorNode != null) {
                return@setOnTouchListener false
            }
            if (event.action == MotionEvent.ACTION_UP) {
                val frame = arSceneView.frame
                if (frame != null) {
                    val hit = frame.hitTest(event.x, event.y).firstOrNull { result ->
                        val trackable = result.trackable
                        trackable is Plane &&
                            trackable.trackingState == TrackingState.TRACKING &&
                            trackable.isPoseInPolygon(result.hitPose)
                    } ?: frame.hitTest(event.x, event.y).firstOrNull()

                    if (hit != null) {
                        placeAltarAtHit(hit)
                    } else {
                        showToast("Point at a textured floor or table surface first")
                    }
                }
            }
            true
        }

        // Per-frame animation loop (60 FPS ARCore render thread)
        arSceneView.onFrame = { _ ->
            val nowNs = System.nanoTime()
            val dt = if (lastFrameNs == 0L) 0.016f
            else ((nowNs - lastFrameNs) / 1_000_000_000f).coerceIn(0.001f, 0.05f)
            lastFrameNs = nowNs
            elapsedSec += dt

            updateAarti(dt)
            updatePetals(dt)
            updateJapaMalaPose(dt, snap = false)
        }
    }

    private fun placeAltarAtHit(hit: com.google.ar.core.HitResult) {
        val anchor = hit.createAnchor() ?: return
        val newAnchorNode = AnchorNode(arSceneView.engine, anchor).apply {
            isEditable = true
        }

        val engine = arSceneView.engine
        val matLoader = arSceneView.materialLoader
        val marbleMat = matLoader.createColorInstance(
            color = Color.rgb(245, 238, 224),
            metallic = 0.04f,
            roughness = 0.34f,
            reflectance = 0.5f
        )
        val goldMat = matLoader.createColorInstance(
            color = Color.rgb(228, 175, 66),
            metallic = 0.85f,
            roughness = 0.24f,
            reflectance = 0.7f
        )

        val altar = Node(engine)
        // Three-tiered marble Simhasana pedestal
        val tier1 = CylinderNode(engine, 0.28f, 0.05f, materialInstance = marbleMat).apply {
            position = Position(0f, 0.025f, 0f)
        }
        val trim1 = CylinderNode(engine, 0.285f, 0.008f, materialInstance = goldMat).apply {
            position = Position(0f, 0.05f, 0f)
        }
        val tier2 = CylinderNode(engine, 0.22f, 0.055f, materialInstance = marbleMat).apply {
            position = Position(0f, 0.0775f, 0f)
        }
        val tier3 = CylinderNode(engine, 0.165f, 0.065f, materialInstance = marbleMat).apply {
            position = Position(0f, 0.1375f, 0f)
        }
        val trim3 = CylinderNode(engine, 0.168f, 0.008f, materialInstance = goldMat).apply {
            position = Position(0f, 0.17f, 0f)
        }

        // Warm sanctuary halo light over the altar
        val altarLight = LightNode(engine, LightManager.Type.POINT) {
            color(1.0f, 0.86f, 0.62f)
            intensity(70_000f)
            falloff(2.0f)
        }.apply {
            position = Position(0f, 0.62f, 0.25f)
        }

        altar.addChildNode(tier1)
        altar.addChildNode(trim1)
        altar.addChildNode(tier2)
        altar.addChildNode(tier3)
        altar.addChildNode(trim3)
        altar.addChildNode(altarLight)

        // Brass Aarti Diya + flickering PointLight
        val diya = Node(engine).apply { isVisible = false }
        val diyaBowl = CylinderNode(engine, 0.036f, 0.024f, materialInstance = goldMat)
        val flameMat = matLoader.createColorInstance(
            color = Color.rgb(255, 165, 45),
            metallic = 0.0f,
            roughness = 0.1f,
            reflectance = 0.9f
        )
        val flame = SphereNode(engine, 0.014f, materialInstance = flameMat).apply {
            position = Position(0f, 0.025f, 0f)
            scale = Scale(0.8f, 1.5f, 0.8f)
        }
        val dLight = LightNode(engine, LightManager.Type.POINT) {
            color(1.0f, 0.62f, 0.20f)
            intensity(55_000f)
            falloff(1.8f)
        }.apply {
            position = Position(0f, 0.045f, 0f)
        }
        diya.addChildNode(diyaBowl)
        diya.addChildNode(flame)
        diya.addChildNode(dLight)
        altar.addChildNode(diya)

        diyaNode = diya
        diyaLight = dLight

        newAnchorNode.addChildNode(altar)
        arSceneView.addChildNode(newAnchorNode)

        anchorNode = newAnchorNode
        altarRoot = altar
        arSceneView.planeRenderer.isVisible = false
        tvPlacementHint.visibility = View.GONE
        vibratePulse(25)

        // Load accurate Radha Krishna 3D GLB model asynchronously onto the Simhasana
        tvPlacementHint.visibility = View.VISIBLE
        tvPlacementHint.text = "Loading Radha Krishna 3D Murti..."
        lifecycleScope.launch {
            val instance = arSceneView.modelLoader.createModelInstance(
                assetFileLocation = "models/krishna.glb"
            )
            val murtiNode = ModelNode(
                modelInstance = instance,
                scaleToUnits = 0.44f,
                centerOrigin = Position(0f, -0.5f, 0f)
            ).apply {
                position = Position(0f, 0.172f, 0f)
            }
            altar.addChildNode(murtiNode)
            tvPlacementHint.visibility = View.GONE
        }
    }

    private fun triggerPushpanjali() {
        val root = altarRoot ?: run {
            showToast("Tap a detected surface to place the Altar first")
            return
        }
        val engine = arSceneView.engine
        val matLoader = arSceneView.materialLoader
        val marigold = matLoader.createColorInstance(Color.rgb(255, 175, 25), 0.0f, 0.6f, 0.2f)
        val crimson = matLoader.createColorInstance(Color.rgb(205, 28, 68), 0.0f, 0.6f, 0.2f)

        repeat(60) { idx ->
            val angle = Random.nextFloat() * (2f * PI.toFloat())
            val radius = Random.nextFloat() * 0.30f
            val x = cos(angle) * radius
            val z = sin(angle) * radius
            val y = 0.72f + Random.nextFloat() * 0.28f

            val petalNode = CubeNode(
                engine = engine,
                size = Size(0.022f, 0.003f, 0.028f),
                materialInstance = if (idx % 2 == 0) marigold else crimson
            ).apply {
                position = Position(x, y, z)
                rotation = Rotation(
                    Random.nextFloat() * 180f,
                    Random.nextFloat() * 180f,
                    Random.nextFloat() * 180f
                )
            }
            root.addChildNode(petalNode)
            petals.add(
                Petal(
                    node = petalNode,
                    x = x,
                    y = y,
                    z = z,
                    vy = -0.10f - Random.nextFloat() * 0.10f,
                    phase = Random.nextFloat() * 6.28f
                )
            )
        }
        vibratePulse(20)
    }

    private fun updatePetals(dt: Float) {
        if (petals.isEmpty()) return
        val iter = petals.iterator()
        while (iter.hasNext()) {
            val p = iter.next()
            if (!p.settled) {
                p.vy = (p.vy - 0.36f * dt).coerceAtLeast(-0.42f)
                p.y += p.vy * dt
                p.x += sin(elapsedSec * 2.4f + p.phase) * 0.10f * dt
                p.z += cos(elapsedSec * 2.0f + p.phase) * 0.10f * dt

                val floorY = if (kotlin.math.hypot(p.x, p.z) < 0.16f) 0.175f else 0.006f
                if (p.y <= floorY) {
                    p.y = floorY
                    p.settled = true
                    p.node.rotation = Rotation(0f, p.phase * 57f, 0f)
                } else {
                    p.node.rotation = Rotation(
                        elapsedSec * 90f + p.phase * 40f,
                        elapsedSec * 70f,
                        elapsedSec * 50f
                    )
                }
                p.node.position = Position(p.x, p.y, p.z)
            } else {
                p.age += dt
                val remain = (1f - p.age / 7.5f).coerceIn(0f, 1f)
                p.node.scale = Scale(remain)
                if (remain <= 0.02f) {
                    altarRoot?.removeChildNode(p.node)
                    iter.remove()
                }
            }
        }
    }

    private fun updateAarti(dt: Float) {
        val diya = diyaNode ?: return
        if (!aartiActive) {
            diya.isVisible = false
            return
        }
        diya.isVisible = true
        aartiAngle -= dt * 1.2f
        val x = sin(aartiAngle) * 0.22f
        val y = 0.42f + cos(aartiAngle) * 0.13f
        val z = 0.28f + cos(aartiAngle) * 0.05f
        diya.position = Position(x, y, z)
    }

    private fun buildJapaMalaNode() {
        val engine = arSceneView.engine
        val matLoader = arSceneView.materialLoader
        val tulsiMat = matLoader.createColorInstance(Color.rgb(154, 102, 58), 0.08f, 0.55f, 0.35f)
        val goldMat = matLoader.createColorInstance(Color.rgb(255, 206, 64), 0.75f, 0.2f, 0.85f)
        tulsiMaterial = tulsiMat
        activeGoldMaterial = goldMat
        val sumeruMat = matLoader.createColorInstance(Color.rgb(232, 168, 48), 0.7f, 0.25f, 0.7f)
        val tasselMat = matLoader.createColorInstance(Color.rgb(214, 48, 54), 0.05f, 0.7f, 0.2f)

        val container = Node(engine).apply {
            isVisible = false
            position = Position(0f, 0f, -0.52f)
        }

        // Dedicated warm key light so the Mala beads glow clearly regardless of room brightness
        val malaLight = LightNode(engine, LightManager.Type.POINT) {
            color(1.0f, 0.88f, 0.65f)
            intensity(55_000f)
            falloff(1.6f)
        }.apply {
            position = Position(0f, 0.06f, 0.28f)
        }
        container.addChildNode(malaLight)

        // 108 Tulsi Beads arranged along an ergonomic teardrop oval
        for (i in 0 until SadhanaStore.BEADS_PER_ROUND) {
            val bead = SphereNode(engine, 0.0092f, materialInstance = tulsiMat)
            container.addChildNode(bead)
            malaBeads.add(bead)
        }

        // Enlarged Sumeru Bead + Golden Cap + Silk Tassel
        val sumeruGroup = Node(engine)
        val sumeru = SphereNode(engine, 0.0155f, materialInstance = sumeruMat)
        val sumeruCap = CylinderNode(engine, 0.011f, 0.012f, materialInstance = goldMat).apply {
            position = Position(0f, -0.014f, 0f)
        }
        val sumeruTassel = CylinderNode(engine, 0.006f, 0.048f, materialInstance = tasselMat).apply {
            position = Position(0f, -0.042f, 0f)
        }
        sumeruGroup.addChildNode(sumeru)
        sumeruGroup.addChildNode(sumeruCap)
        sumeruGroup.addChildNode(sumeruTassel)
        container.addChildNode(sumeruGroup)
        sumeruNode = sumeruGroup

        // Register directly in ARSceneView scene graph (cameraNode children aren't scene renderables)
        arSceneView.addChildNode(container)
        malaContainer = container
        layoutMalaBeads(store.currentBead)
    }

    private fun updateJapaMalaPose(dt: Float, snap: Boolean) {
        if (currentMode != "japa") return
        val container = malaContainer ?: return
        val cam = arSceneView.cameraNode
        val camPos = cam.worldPosition
        val fwd = cam.forwardDirection

        val fx = fwd.x
        val fz = fwd.z
        val fLen = kotlin.math.hypot(fx, fz)
        val nx = if (fLen > 0.001f) fx / fLen else 0f
        val nz = if (fLen > 0.001f) fz / fLen else -1f

        val targetX = camPos.x + nx * 0.52f
        val targetY = camPos.y - 0.08f
        val targetZ = camPos.z + nz * 0.52f

        if (snap) {
            container.position = Position(targetX, targetY, targetZ)
        } else {
            val cur = container.position
            val alpha = (dt * 6f).coerceIn(0f, 1f)
            container.position = Position(
                cur.x + (targetX - cur.x) * alpha,
                cur.y + (targetY - cur.y) * alpha,
                cur.z + (targetZ - cur.z) * alpha
            )
        }

        container.lookAt(
            Position(camPos.x, container.position.y + 0.02f, camPos.z),
            Position(0f, 1f, 0f)
        )
    }

    private fun layoutMalaBeads(activeIndex: Int) {
        val totalSlots = SadhanaStore.BEADS_PER_ROUND + 1
        val offset = 0.5f - (activeIndex + 1).toFloat() / totalSlots

        fun teardropPos(uRaw: Float): Position {
            val u = ((uRaw % 1f) + 1f) % 1f
            val theta = u * 2f * PI.toFloat()
            val x = sin(theta) * 0.115f * (0.75f + 0.25f * (1f - cos(theta)) * 0.5f)
            val y = cos(theta) * 0.155f
            val z = -cos(theta) * 0.03f
            return Position(x, y, z)
        }

        sumeruNode?.position = teardropPos(offset)

        for (i in malaBeads.indices) {
            val slot = i + 1
            val u = slot.toFloat() / totalSlots + offset
            val bead = malaBeads[i]
            bead.position = teardropPos(u)
            if (i == activeIndex) {
                bead.scale = Scale(1.42f)
                if (highlightedBeadIndex != i) {
                    bead.materialInstance = activeGoldMaterial
                }
            } else {
                bead.scale = Scale(1.0f)
                if (highlightedBeadIndex == i) {
                    bead.materialInstance = tulsiMaterial
                }
            }
        }
        highlightedBeadIndex = activeIndex
    }

    private fun switchMode(mode: String) {
        currentMode = mode
        val isDarshan = mode == "darshan"

        darshanHud.visibility = if (isDarshan) View.VISIBLE else View.GONE
        japaHud.visibility = if (isDarshan) View.GONE else View.VISIBLE

        btnModeDarshan.setBackgroundResource(if (isDarshan) R.drawable.bg_gold_pill else android.R.color.transparent)
        btnModeDarshan.setTextColor(if (isDarshan) Color.parseColor("#1B1203") else Color.parseColor("#C2B8A3"))
        btnModeJapa.setBackgroundResource(if (!isDarshan) R.drawable.bg_gold_pill else android.R.color.transparent)
        btnModeJapa.setTextColor(if (!isDarshan) Color.parseColor("#1B1203") else Color.parseColor("#C2B8A3"))

        anchorNode?.isVisible = isDarshan
        malaContainer?.isVisible = !isDarshan
        if (!isDarshan) {
            updateJapaMalaPose(0.016f, snap = true)
        }
        arSceneView.planeRenderer.isVisible = isDarshan && anchorNode == null
    }

    private fun setupHUDListeners() {
        btnModeDarshan.setOnClickListener { switchMode("darshan") }
        btnModeJapa.setOnClickListener { switchMode("japa") }

        btnTanpura.setOnClickListener {
            if (!audio.soundEnabled) {
                audio.soundEnabled = true
                syncAudioUI()
            }
            audio.toggleTanpura()
            syncAudioUI()
        }

        btnSound.setOnClickListener {
            audio.soundEnabled = !audio.soundEnabled
            if (!audio.soundEnabled) audio.stopTanpura()
            syncAudioUI()
        }

        findViewById<Button>(R.id.btnOfferFlowers).setOnClickListener { triggerPushpanjali() }

        btnOfferAarti.setOnClickListener {
            if (anchorNode == null) {
                showToast("Tap a detected surface to place the Altar first")
                return@setOnClickListener
            }
            aartiActive = !aartiActive
            btnOfferAarti.setBackgroundResource(if (aartiActive) R.drawable.bg_gold_pill else R.drawable.bg_glass_pill)
            btnOfferAarti.setTextColor(if (aartiActive) Color.parseColor("#1B1203") else Color.parseColor("#FAF5EA"))
        }

        findViewById<Button>(R.id.btnRingBell).setOnClickListener {
            audio.playTempleBell()
            vibratePulse(20)
        }

        findViewById<Button>(R.id.btnReplace).setOnClickListener {
            anchorNode?.let {
                arSceneView.removeChildNode(it)
                it.destroy()
            }
            anchorNode = null
            altarRoot = null
            diyaNode = null
            diyaLight = null
            petals.clear()
            aartiActive = false
            btnOfferAarti.setBackgroundResource(R.drawable.bg_glass_pill)
            btnOfferAarti.setTextColor(Color.parseColor("#FAF5EA"))
            arSceneView.planeRenderer.isVisible = true
            tvPlacementHint.text = "Move phone slowly over a floor or table, then tap a glowing surface to anchor Krishna"
            tvPlacementHint.visibility = View.VISIBLE
        }

        findViewById<View>(R.id.japaTapZone).setOnClickListener { advanceJapa() }
        findViewById<Button>(R.id.btnJapaAdvance).setOnClickListener { advanceJapa() }
        findViewById<Button>(R.id.btnJapaReset).setOnClickListener {
            store.resetCurrentRound()
            layoutMalaBeads(store.currentBead)
            syncJapaHUD()
        }
    }

    private fun advanceJapa() {
        tvTapHint.visibility = View.GONE
        val res = store.advanceBead()
        layoutMalaBeads(res.currentBead)
        syncJapaHUD()

        if (res.roundCompleted) {
            vibratePattern(longArrayOf(0, 40, 60, 40))
            audio.playRoundChime()
            showToast("Round ${store.todayRounds} Complete — Mala Reversed at Sumeru")
        } else {
            vibratePulse(20)
            audio.playBeadTick()
        }
    }

    private fun syncJapaHUD() {
        tvBeadCount.text = "Bead: ${store.mantrasInRound} / 108"
        tvRoundCount.text = "Rounds: ${store.todayRounds} / ${store.targetRounds}"
        tvDirection.text = if (store.direction == 1) "Forward" else "Reversed at Sumeru"
        tvStats.text = "Streak: ${store.streakDays}d • Total: ${store.lifetimeMantras}"
    }

    private fun syncAudioUI() {
        btnSound.text = if (audio.soundEnabled) "Sound On" else "Muted"
        btnTanpura.setBackgroundResource(if (audio.tanpuraActive) R.drawable.bg_gold_pill else R.drawable.bg_glass_pill)
        btnTanpura.setTextColor(if (audio.tanpuraActive) Color.parseColor("#1B1203") else Color.parseColor("#FAF5EA"))
    }

    private fun showToast(msg: String) {
        tvToast.text = msg
        tvToast.visibility = View.VISIBLE
        mainHandler.removeCallbacksAndMessages(null)
        mainHandler.postDelayed({ tvToast.visibility = View.GONE }, 3000)
    }

    @Suppress("DEPRECATION")
    private fun getVibrator(): Vibrator? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            vm?.defaultVibrator
        } else {
            getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
    }

    @Suppress("DEPRECATION")
    private fun vibratePulse(ms: Long) {
        val v = getVibrator() ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
        } else {
            v.vibrate(ms)
        }
    }

    @Suppress("DEPRECATION")
    private fun vibratePattern(pattern: LongArray) {
        val v = getVibrator() ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            v.vibrate(VibrationEffect.createWaveform(pattern, -1))
        } else {
            v.vibrate(pattern, -1)
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        audio.stopTanpura()
    }
}
