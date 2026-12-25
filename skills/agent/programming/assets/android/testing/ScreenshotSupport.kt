package {{PACKAGE}}.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.captureRoboImage
import com.github.takahirom.roborazzi.captureScreenRoboImage
import org.robolectric.RuntimeEnvironment

enum class ScreenshotDevice(
    val label: String,
    val widthDp: Int,
    val heightDp: Int,
    val fontScale: Float,
    val density: String = "xhdpi",
) {
    W360("w360", 360, 780, 1f),
    W412("w412", 412, 915, 1f),
    W360_FONT_130("w360-font130", 360, 780, 1.3f),
    CATALOG("catalog", 412, 915, 1f, "mdpi"),
}

private const val PAGE_WINDOW_DP = 6000
private val PAGE_BOTTOM_PADDING = 40.dp
private const val SHOT_TAG = "screenshot"
private const val OUTPUT_DIR = "build/outputs/roborazzi"
private const val DIALOG_SETTLE_MS = 1_000L

private fun outputPath(device: ScreenshotDevice, name: String): String =
    "$OUTPUT_DIR/${name}_${device.label}.png"

private fun launch(device: ScreenshotDevice, heightDp: Int): ActivityScenario<ComponentActivity> {
    RuntimeEnvironment.setQualifiers("w${device.widthDp}dp-h${heightDp}dp-${device.density}")
    RuntimeEnvironment.setFontScale(device.fontScale)
    return ActivityScenario.launch(ComponentActivity::class.java)
}

/** Captures a full scrolling page by rendering in a tall window and cropping below the lowest text or control. */
fun ComposeTestRule.capturePage(
    device: ScreenshotDevice,
    name: String,
    content: @Composable () -> Unit,
) {
    var height by mutableStateOf<Dp?>(null)
    launch(device, PAGE_WINDOW_DP).use { scenario ->
        scenario.onActivity { activity ->
            activity.setContent {
                val size = height?.let { Modifier.fillMaxWidth().height(it) } ?: Modifier.fillMaxSize()
                Box(size.testTag(SHOT_TAG)) { {{THEME_NAME}}(content = content) }
            }
        }
        waitForIdle()
        val density = RuntimeEnvironment.getApplication().resources.displayMetrics.density
        // The merged tree has a button as one node with its whole size, not only the text inside.
        val bottom = onAllNodes(SemanticsMatcher("leaf") { it.children.isEmpty() })
            .fetchSemanticsNodes()
            .maxOfOrNull { it.boundsInRoot.bottom } ?: 0f
        height = (bottom / density).dp + PAGE_BOTTOM_PADDING
        waitForIdle()
        onNodeWithTag(SHOT_TAG).captureRoboImage(outputPath(device, name))
    }
}

/** Captures a fixed-height screen (including dialogs) while advancing the clock explicitly so blinking cursors never hang. */
@OptIn(ExperimentalRoborazziApi::class)
fun ComposeTestRule.captureScreen(
    device: ScreenshotDevice,
    name: String,
    prepare: ComposeTestRule.() -> Unit = {},
    content: @Composable () -> Unit,
) {
    launch(device, device.heightDp).use { scenario ->
        mainClock.autoAdvance = false
        scenario.onActivity { activity -> activity.setContent { {{THEME_NAME}}(content = content) } }
        mainClock.advanceTimeBy(DIALOG_SETTLE_MS)
        prepare()
        mainClock.advanceTimeBy(DIALOG_SETTLE_MS)
        captureScreenRoboImage(outputPath(device, name))
    }
}
