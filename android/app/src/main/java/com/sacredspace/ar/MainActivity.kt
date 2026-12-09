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
import com.google.android.filament.Engine
import com.google.android.filament.LightManager
import com.google.android.filament.MaterialInstance
import com.google.android.filament.Skybox
import com.google.ar.core.Config
import com.google.ar.core.HitResult
import com.google.ar.core.Plane
import com.google.ar.core.TrackingState
import io.github.sceneview.SceneView
import io.github.sceneview.ar.ARSceneView
import io.github.sceneview.ar.node.AnchorNode
import io.github.sceneview.loaders.MaterialLoader
import io.github.sceneview.loaders.ModelLoader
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
import kotlin.math.hypot
import kotlin.math.sin
import kotlin.random.Random

class MainActivity : AppCompatActivity() {

    private lateinit var sceneView: SceneView
    private lateinit var arContainer: FrameLayout
    private var arSceneView: ARSceneView? = null

    private lateinit var store: SadhanaStore
    private val audio = SacredAudio()
    private val mainHandler = Handler(Looper.getMainLooper())

    // HUD Views
    private lateinit var darshanHud: FrameLayout
    private lateinit var japaHud: FrameLayout
    private lateinit var tvPlacementHint: TextView
    private lateinit var btnModeDarshan: Button
    private lateinit var btnModeJapa: Button
    private lateinit var btnDarshanAr: Button
    private lateinit var btnReplace: Button
    private lateinit var btnTanpura: Button
    private lateinit var btnSound: Button
    private lateinit var btnOfferAarti: Button
    private lateinit var tvBeadCount: TextView
    private lateinit var tvRoundCount: TextView
    private lateinit var tvDirection: TextView
    private lateinit var tvStats: TextView
    private lateinit var tvTapHint: TextView
    private lateinit var tvToast: TextView

    // Mode State: AR applies ONLY to Darshan when toggled ON
    private var currentMode = "darshan"
    private var darshanArActive = false

    // Shared Altar & Offering state (bound to whichever view is active: Normal SceneView or ARSceneView)
    private data class AltarBundle(
        val root: Node,
        val diyaNode: Node,
        val engine: Engine,
        val matLoader: MaterialLoader
    )

    private data class Petal(
        val node: CubeNode,
        val parent: Node,
        var x: Float,
        var y: Float,
        var z: Float,
        var vy: Float,
        val phase: Float,
        var settled: Boolean = false,
        var age: Float = 0f
    )

    private var normalAltar: AltarBundle? = null
    private var arAnchorNode: AnchorNode? = null
    private var arAltar: AltarBundle? = null
    private var aartiActive = false
    private var aartiAngle = 0f
    private val petals = mutableListOf<Petal>()

    // Mode B: Non-AR Japa Mala inside SceneView
    private var malaContainer: Node? = null
    private var malaAttached = false
    private val malaBeads = mutableListOf<Node>()
    private var sumeruNode: Node? = null
    private var activeBeadNode: Node? = null
    private var highlightedBeadIndex = -1
    private var targetWheelOffset = 0f
    private var currentWheelOffset = 0f
    private var rippleTimer = -1f

    private var elapsedSec = 0f
    private var lastFrameNs = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        store = SadhanaStore(this)
        bindViews()
        setupNormalSceneView()
        setupHUDListeners()
        switchMode("darshan")
        syncJapaHUD()
        syncAudioUI()
    }

    private fun bindViews() {
        sceneView = findViewById(R.id.sceneView)
        arContainer = findViewById(R.id.arContainer)
        darshanHud = findViewById(R.id.darshanHud)
        japaHud = findViewById(R.id.japaHud)
        tvPlacementHint = findViewById(R.id.tvPlacementHint)
        btnModeDarshan = findViewById(R.id.btnModeDarshan)
        btnModeJapa = findViewById(R.id.btnModeJapa)
        btnDarshanAr = findViewById(R.id.btnDarshanAr)
        btnReplace = findViewById(R.id.btnReplace)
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

    private fun setupNormalSceneView() {
        sceneView.lifecycle = lifecycle
        sceneView.skybox = Skybox.Builder()
            .color(0.035f, 0.051f, 0.102f, 1.0f) // #090D1A deep temple indigo
            .build(sceneView.engine)

        // Build Normal 3D Darshan Altar (no AR needed)
        normalAltar = createAltarBundle(
            engine = sceneView.engine,
            matLoader = sceneView.materialLoader,
            modelLoader = sceneView.modelLoader,
            includeFloorDisc = true
        ).also { bundle ->
            sceneView.addChildNode(bundle.root)
        }

        // Build Non-AR 108-bead Tulsi Japa Mala
        buildJapaMalaNode()

        sceneView.onFrame = { _ ->
            val nowNs = System.nanoTime()
            val dt = if (lastFrameNs == 0L) 0.016f
            else ((nowNs - lastFrameNs) / 1_000_000_000f).coerceIn(0.001f, 0.05f)
            lastFrameNs = nowNs
            elapsedSec += dt

            if (!darshanArActive) {
                updateAarti(dt, normalAltar)
                updatePetals(dt)
                updateJapaWheelAnimation(dt)
            }
        }
    }

    private fun createAltarBundle(
        engine: Engine,
        matLoader: MaterialLoader,
        modelLoader: ModelLoader,
        includeFloorDisc: Boolean,
        onModelReady: (() -> Unit)? = null
    ): AltarBundle {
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

        if (includeFloorDisc) {
            val floorMat = matLoader.createColorInstance(
                color = Color.rgb(24, 28, 44),
                metallic = 0.18f,
                roughness = 0.28f,
                reflectance = 0.4f
            )
            val floorDisc = CylinderNode(engine, 0.72f, 0.008f, materialInstance = floorMat).apply {
                position = Position(0f, -0.004f, 0f)
            }
            altar.addChildNode(floorDisc)
        }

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

        val altarLight = LightNode(engine, LightManager.Type.POINT) {
            color(1.0f, 0.88f, 0.68f)
            intensity(85_000f)
            falloff(2.2f)
        }.apply {
            position = Position(0f, 0.65f, 0.35f)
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

        // Load Radha Krishna 3D GLB model onto the Simhasana
        lifecycleScope.launch {
            try {
                val instance = modelLoader.createModelInstance(assetFileLocation = "models/krishna.glb")
                val murtiNode = ModelNode(
                    modelInstance = instance,
                    scaleToUnits = 0.44f,
                    centerOrigin = Position(0f, -0.5f, 0f)
                ).apply {
                    position = Position(0f, 0.172f, 0f)
                }
                altar.addChildNode(murtiNode)
            } finally {
                onModelReady?.invoke()
            }
        }

        return AltarBundle(altar, diya, engine, matLoader)
    }

    // ==================== DARSHAN AR MODE (ONLY FOR DARSHAN) ====================

    private fun setDarshanArEnabled(enabled: Boolean) {
        if (darshanArActive == enabled) return
        darshanArActive = enabled

        btnDarshanAr.text = if (enabled) "AR: On" else "AR: Off"
        btnDarshanAr.setBackgroundResource(if (enabled) R.drawable.bg_gold_pill else R.drawable.bg_glass_pill)
        btnDarshanAr.setTextColor(if (enabled) Color.parseColor("#1B1203") else Color.parseColor("#FAF5EA"))
        btnReplace.visibility = if (enabled) View.VISIBLE else View.GONE

        clearPetals()
        aartiActive = false
        btnOfferAarti.setBackgroundResource(R.drawable.bg_glass_pill)
        btnOfferAarti.setTextColor(Color.parseColor("#FAF5EA"))

        if (enabled) {
            sceneView.visibility = View.GONE
            arContainer.visibility = View.VISIBLE
            startARSessionView()
        } else {
            stopARSessionView()
            arContainer.visibility = View.GONE
            sceneView.visibility = View.VISIBLE
            tvPlacementHint.visibility = View.GONE
        }
    }

    private fun startARSessionView() {
        stopARSessionView()
        val arView = ARSceneView(this).apply {
            lifecycle = this@MainActivity.lifecycle
            planeRenderer.isEnabled = true
            planeRenderer.isVisible = true
            configureSession { _, config ->
                config.depthMode = Config.DepthMode.AUTOMATIC
                config.instantPlacementMode = Config.InstantPlacementMode.LOCAL_Y_UP
                config.lightEstimationMode = Config.LightEstimationMode.ENVIRONMENTAL_HDR
                config.planeFindingMode = Config.PlaneFindingMode.HORIZONTAL
            }
            setOnTouchListener { _, event ->
                if (arAnchorNode != null) return@setOnTouchListener false
                if (event.action == MotionEvent.ACTION_UP) {
                    val f = frame
                    if (f != null) {
                        val hit = f.hitTest(event.x, event.y).firstOrNull { result ->
                            val t = result.trackable
                            t is Plane &&
                                t.trackingState == TrackingState.TRACKING &&
                                t.isPoseInPolygon(result.hitPose)
                        } ?: f.hitTest(event.x, event.y).firstOrNull()

                        if (hit != null) {
                            placeAltarInAR(this, hit)
                        } else {
                            showToast("Point at a floor or table surface first")
                        }
                    }
                }
                true
            }
            onFrame = { _ ->
                val nowNs = System.nanoTime()
                val dt = if (lastFrameNs == 0L) 0.016f
                else ((nowNs - lastFrameNs) / 1_000_000_000f).coerceIn(0.001f, 0.05f)
                lastFrameNs = nowNs
                elapsedSec += dt

                updateAarti(dt, arAltar)
                updatePetals(dt)
            }
        }

        arContainer.addView(
            arView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        arSceneView = arView
        tvPlacementHint.text = "Move phone slowly over a floor or table, then tap to anchor Krishna in AR"
        tvPlacementHint.visibility = View.VISIBLE
    }

    private fun placeAltarInAR(arView: ARSceneView, hit: HitResult) {
        val anchor = hit.createAnchor() ?: return
        val newAnchor = AnchorNode(arView.engine, anchor).apply {
            isEditable = true
        }
        tvPlacementHint.text = "Loading Radha Krishna 3D Murti..."
        val bundle = createAltarBundle(
            engine = arView.engine,
            matLoader = arView.materialLoader,
            modelLoader = arView.modelLoader,
            includeFloorDisc = false
        ) {
            if (darshanArActive) {
                tvPlacementHint.visibility = View.GONE
            }
        }
        newAnchor.addChildNode(bundle.root)
        arView.addChildNode(newAnchor)
        arAnchorNode = newAnchor
        arAltar = bundle
        arView.planeRenderer.isVisible = false
        vibratePulse(25)
    }

    private fun stopARSessionView() {
        arAnchorNode?.let { anchor ->
            arSceneView?.removeChildNode(anchor)
            anchor.destroy()
        }
        arAnchorNode = null
        arAltar = null
        arSceneView?.let { arView ->
            arContainer.removeView(arView)
            arView.destroy()
        }
        arSceneView = null
    }

    // ==================== OFFERINGS (SHARED NORMAL & AR DARSHAN) ====================

    private fun activeAltarBundle(): AltarBundle? {
        return if (darshanArActive) arAltar else normalAltar
    }

    private fun triggerPushpanjali() {
        val bundle = activeAltarBundle() ?: run {
            showToast("Tap a detected surface to place the Altar first")
            return
        }
        val marigold = bundle.matLoader.createColorInstance(Color.rgb(255, 175, 25), 0.0f, 0.6f, 0.2f)
        val crimson = bundle.matLoader.createColorInstance(Color.rgb(205, 28, 68), 0.0f, 0.6f, 0.2f)

        repeat(60) { idx ->
            val angle = Random.nextFloat() * (2f * PI.toFloat())
            val radius = Random.nextFloat() * 0.30f
            val x = cos(angle) * radius
            val z = sin(angle) * radius
            val y = 0.72f + Random.nextFloat() * 0.28f

            val petalNode = CubeNode(
                engine = bundle.engine,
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
            bundle.root.addChildNode(petalNode)
            petals.add(
                Petal(
                    node = petalNode,
                    parent = bundle.root,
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

                val floorY = if (hypot(p.x, p.z) < 0.16f) 0.175f else 0.006f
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
                    p.parent.removeChildNode(p.node)
                    iter.remove()
                }
            }
        }
    }

    private fun clearPetals() {
        petals.forEach { it.parent.removeChildNode(it.node) }
        petals.clear()
    }

    private fun updateAarti(dt: Float, bundle: AltarBundle?) {
        val diya = bundle?.diyaNode ?: return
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

    // ==================== MODE B: NON-AR JAPA MALA ====================

    private fun buildJapaMalaNode() {
        val engine = sceneView.engine
        val modelLoader = sceneView.modelLoader

        val container = Node(engine).apply {
            position = Position(0f, 0.02f, 0f)
        }

        val malaKeyLight = LightNode(engine, LightManager.Type.POINT) {
            color(1.0f, 0.92f, 0.74f)
            intensity(95_000f)
            falloff(2.2f)
        }.apply {
            position = Position(0.08f, 0.14f, 0.36f)
        }
        val malaFillLight = LightNode(engine, LightManager.Type.POINT) {
            color(0.95f, 0.80f, 0.56f)
            intensity(45_000f)
            falloff(2.2f)
        }.apply {
            position = Position(-0.14f, -0.10f, 0.28f)
        }
        container.addChildNode(malaKeyLight)
        container.addChildNode(malaFillLight)

        malaContainer = container

        // Load high-craft sculpted Tulsi bead instances, Sumeru crown + tassel, active halo bead, and braided cord
        lifecycleScope.launch {
            val cordInst = modelLoader.loadModelInstance("models/mala_cord.glb")
            if (cordInst != null) {
                container.addChildNode(ModelNode(modelInstance = cordInst, autoAnimate = false))
            }

            val beadInstances = modelLoader.loadInstancedModel("models/tulsi_bead.glb", SadhanaStore.BEADS_PER_ROUND)
            beadInstances.forEach { inst ->
                val node = ModelNode(modelInstance = inst, autoAnimate = false)
                container.addChildNode(node)
                malaBeads.add(node)
            }

            val sumeruInst = modelLoader.loadModelInstance("models/sumeru.glb")
            if (sumeruInst != null) {
                val sNode = ModelNode(modelInstance = sumeruInst, autoAnimate = false)
                container.addChildNode(sNode)
                sumeruNode = sNode
            }

            val activeInst = modelLoader.loadModelInstance("models/active_bead.glb")
            if (activeInst != null) {
                val aNode = ModelNode(modelInstance = activeInst, autoAnimate = false)
                container.addChildNode(aNode)
                activeBeadNode = aNode
            }

            setActiveBeadTarget(store.currentBead, snap = true)
        }
    }

    private fun setActiveBeadTarget(activeIndex: Int, snap: Boolean = false) {
        val totalSlots = SadhanaStore.BEADS_PER_ROUND + 1
        targetWheelOffset = 0.5f - (activeIndex + 1).toFloat() / totalSlots
        if (snap) {
            currentWheelOffset = targetWheelOffset
        }

        for (i in malaBeads.indices) {
            val bead = malaBeads[i]
            if (i == activeIndex) {
                bead.isVisible = false
            } else {
                bead.isVisible = true
                bead.scale = Scale(1.0f)
            }
        }
        highlightedBeadIndex = activeIndex
        applyWheelPositions(currentWheelOffset)
    }

    private fun updateJapaWheelAnimation(dt: Float) {
        if (currentMode != "japa" || !malaAttached) return

        var diff = targetWheelOffset - currentWheelOffset
        while (diff > 0.5f) diff -= 1f
        while (diff < -0.5f) diff += 1f

        val moved = kotlin.math.abs(diff) > 0.0002f
        if (moved) {
            currentWheelOffset += diff * (dt * 14f).coerceIn(0f, 1f)
        } else {
            currentWheelOffset = targetWheelOffset
        }

        if (rippleTimer >= 0f) {
            rippleTimer += dt * 1.1f
            if (rippleTimer >= 1f) {
                rippleTimer = -1f
                setActiveBeadTarget(store.currentBead, snap = false)
            }
        }

        // Gentle alive pulse on the golden active bead halo
        activeBeadNode?.let { aNode ->
            val pulse = 1.0f + sin(elapsedSec * 4.0f) * 0.07f
            aNode.scale = Scale(pulse)
        }

        if (moved || rippleTimer >= 0f) {
            applyWheelPositions(currentWheelOffset)
        }
    }

    private fun applyWheelPositions(offset: Float) {
        if (malaBeads.isEmpty()) return
        val totalSlots = SadhanaStore.BEADS_PER_ROUND + 1

        fun teardropPos(uRaw: Float): Position {
            val u = ((uRaw % 1f) + 1f) % 1f
            val theta = u * 2f * PI.toFloat()
            val x = sin(theta) * 0.11f * (0.76f + 0.24f * (1f - cos(theta)) * 0.5f)
            val y = cos(theta) * 0.142f
            val z = -cos(theta) * 0.022f
            return Position(x, y, z)
        }

        fun teardropTangentDegZ(uRaw: Float): Float {
            val p0 = teardropPos(uRaw - 0.004f)
            val p1 = teardropPos(uRaw + 0.004f)
            val dx = p1.x - p0.x
            val dy = p1.y - p0.y
            return Math.toDegrees(kotlin.math.atan2(dy.toDouble(), dx.toDouble())).toFloat() - 90f
        }

        sumeruNode?.let { sNode ->
            sNode.position = teardropPos(offset)
            sNode.rotation = Rotation(0f, 0f, sin(elapsedSec * 2.0f) * 2.5f)
        }

        for (i in malaBeads.indices) {
            val slot = i + 1
            val u = slot.toFloat() / totalSlots + offset
            val bead = malaBeads[i]
            val pos = teardropPos(u)
            val rotZ = teardropTangentDegZ(u)
            bead.position = pos
            bead.rotation = Rotation(0f, 0f, rotZ)

            if (i == highlightedBeadIndex) {
                activeBeadNode?.let { aNode ->
                    aNode.position = pos
                    aNode.rotation = Rotation(0f, 0f, rotZ)
                }
            }

            if (rippleTimer >= 0f) {
                val norm = i.toFloat() / SadhanaStore.BEADS_PER_ROUND
                val dist = kotlin.math.abs(norm - rippleTimer)
                val wave = (1f - dist * 10f).coerceIn(0f, 1f)
                bead.scale = Scale(1.0f + wave * 0.42f)
            }
        }
    }

    // ==================== MODE SWITCHING ====================

    private fun switchMode(mode: String) {
        currentMode = mode
        val isDarshan = mode == "darshan"

        darshanHud.visibility = if (isDarshan) View.VISIBLE else View.GONE
        japaHud.visibility = if (isDarshan) View.GONE else View.VISIBLE

        btnModeDarshan.setBackgroundResource(if (isDarshan) R.drawable.bg_gold_pill else android.R.color.transparent)
        btnModeDarshan.setTextColor(if (isDarshan) Color.parseColor("#1B1203") else Color.parseColor("#C2B8A3"))
        btnModeJapa.setBackgroundResource(if (!isDarshan) R.drawable.bg_gold_pill else android.R.color.transparent)
        btnModeJapa.setTextColor(if (!isDarshan) Color.parseColor("#1B1203") else Color.parseColor("#C2B8A3"))

        if (!isDarshan) {
            // AR mode NEVER applies to Japa: cleanly turn off AR camera if it was running
            if (darshanArActive) {
                setDarshanArEnabled(false)
            }
            normalAltar?.root?.isVisible = false
            malaContainer?.let { container ->
                if (!malaAttached) {
                    sceneView.addChildNode(container)
                    malaAttached = true
                }
            }
            sceneView.cameraManipulator = SceneView.createDefaultCameraManipulator(
                orbitHomePosition = Position(0f, 0.02f, 0.46f),
                targetPosition = Position(0f, 0.02f, 0f)
            )
            setActiveBeadTarget(store.currentBead, snap = true)
        } else {
            malaContainer?.let { container ->
                if (malaAttached) {
                    sceneView.removeChildNode(container)
                    malaAttached = false
                }
            }
            normalAltar?.root?.isVisible = true
            sceneView.cameraManipulator = SceneView.createDefaultCameraManipulator(
                orbitHomePosition = Position(0f, 0.48f, 1.15f),
                targetPosition = Position(0f, 0.25f, 0f)
            )
            if (!darshanArActive) {
                tvPlacementHint.visibility = View.GONE
            }
        }
    }

    private fun setupHUDListeners() {
        btnModeDarshan.setOnClickListener { switchMode("darshan") }
        btnModeJapa.setOnClickListener { switchMode("japa") }

        btnDarshanAr.setOnClickListener {
            if (currentMode != "darshan") return@setOnClickListener
            setDarshanArEnabled(!darshanArActive)
        }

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
            if (activeAltarBundle() == null) {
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

        btnReplace.setOnClickListener {
            if (!darshanArActive) return@setOnClickListener
            arAnchorNode?.let { anchor ->
                arSceneView?.removeChildNode(anchor)
                anchor.destroy()
            }
            arAnchorNode = null
            arAltar = null
            clearPetals()
            aartiActive = false
            btnOfferAarti.setBackgroundResource(R.drawable.bg_glass_pill)
            btnOfferAarti.setTextColor(Color.parseColor("#FAF5EA"))
            arSceneView?.planeRenderer?.isVisible = true
            tvPlacementHint.text = "Move phone slowly over a floor or table, then tap to anchor Krishna in AR"
            tvPlacementHint.visibility = View.VISIBLE
        }

        findViewById<View>(R.id.japaTapZone).setOnClickListener { advanceJapa() }
        findViewById<Button>(R.id.btnJapaAdvance).setOnClickListener { advanceJapa() }
        findViewById<Button>(R.id.btnJapaReset).setOnClickListener {
            store.resetCurrentRound()
            setActiveBeadTarget(store.currentBead, snap = false)
            syncJapaHUD()
        }
    }

    private fun advanceJapa() {
        tvTapHint.visibility = View.GONE
        val res = store.advanceBead()
        setActiveBeadTarget(res.currentBead, snap = false)
        syncJapaHUD()

        if (res.roundCompleted) {
            rippleTimer = 0f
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
        stopARSessionView()
        audio.stopTanpura()
    }
}
