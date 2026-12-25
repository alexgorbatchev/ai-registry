package {{PACKAGE}}.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import {{PACKAGE}}.core.UpdateAction
import {{PACKAGE}}.core.UpdateNote
import {{PACKAGE}}.core.UpdateView
import io.github.alexgorbatchev.updater.State.Kind

/** Everything there is to say and do about updates. Place it where it can scroll, because notes have any length. */
@Composable
fun UpdateCard(view: UpdateView, onAction: (UpdateAction) -> Unit, modifier: Modifier = Modifier) {
    Card(modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("App updates", style = MaterialTheme.typography.titleMedium)
            view.message?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
            if (view.kind == Kind.AVAILABLE) view.notes.forEach { Note(it) }
            view.progress?.let { LinearProgressIndicator(progress = { it }, modifier = Modifier.fillMaxWidth()) }
            view.button?.let { button ->
                if (button.action == UpdateAction.CANCEL) {
                    OutlinedButton(onClick = { onAction(button.action) }) { Text(button.label) }
                } else {
                    Button(onClick = { onAction(button.action) }) { Text(button.label) }
                }
            }
        }
    }
}

@Composable
private fun Note(note: UpdateNote) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        if (note.item) Text("•", style = MaterialTheme.typography.bodyMedium)
        Text(note.text, style = MaterialTheme.typography.bodyMedium)
    }
}
