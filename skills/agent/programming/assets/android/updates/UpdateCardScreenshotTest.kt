package {{PACKAGE}}.ui

import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.unit.dp
import {{PACKAGE}}.core.UpdateNote
import {{PACKAGE}}.core.UpdateView
import io.github.alexgorbatchev.updater.State.Kind
import io.github.alexgorbatchev.updater.State.Reason
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(application = Application::class, sdk = [35])
class UpdateCardScreenshotTest {
    @get:Rule
    val composeRule = createEmptyComposeRule()

    private val notes = listOf(
        UpdateNote(item = false, text = "This release is about reading in the dark."),
        UpdateNote(item = true, text = "Every screen follows the dark theme of the phone, including the parts that did not before."),
        UpdateNote(item = true, text = "Lists open faster."),
    )

    private fun capture(device: ScreenshotDevice, name: String, vararg views: UpdateView) {
        composeRule.capturePage(device, name) {
            Surface {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    views.forEach { UpdateCard(it, onAction = {}) }
                }
            }
        }
    }

    @Test
    fun offer() {
        val view = UpdateView(Kind.AVAILABLE, version = "1.2.0", notes = notes, size = 2_340_000)
        capture(ScreenshotDevice.W412, "update-offer", view)
        capture(ScreenshotDevice.W360_FONT_130, "update-offer", view)
    }

    @Test
    fun checks() = capture(
        ScreenshotDevice.W412,
        "update-checks",
        UpdateView(Kind.IDLE),
        UpdateView(Kind.CHECKING),
        UpdateView(Kind.CURRENT),
        UpdateView(Kind.UNREACHABLE),
    )

    @Test
    fun installation() = capture(
        ScreenshotDevice.W412,
        "update-installation",
        UpdateView(Kind.PERMISSION, version = "1.2.0"),
        UpdateView(Kind.DOWNLOADING, version = "1.2.0", done = 900_000, size = 2_340_000),
        UpdateView(Kind.INSTALLING, version = "1.2.0"),
        UpdateView(Kind.CONFIRMING, version = "1.2.0"),
        UpdateView(Kind.FAILED, version = "1.2.0", reason = Reason.NETWORK),
    )
}
