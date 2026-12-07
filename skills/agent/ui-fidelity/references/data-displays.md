# Metrics and charts

## Decide what the user can compare

Define what each reading measures. Identify the entity or population, unit, denominator for a percentage, aggregation, sample window, and rounding. Put the distinctions that change interpretation at the point of comparison. For example, label a whole-account total and a filtered-list subtotal by scope. In a table, use the [measurement column’s visible information control](collections.md#keep-columns-aligned-as-the-view-changes) to explain excluded items, the sample window, or whether a parent already includes its children.

When two surfaces claim to show the same quantity, give them the same observation, aggregation, and formatter. Pick a group with two members contributing known values. Follow the number from its summary to the group row and its inspector, then expand the row. Expanding a subtotal must leave the grand total unchanged. If two readings legitimately cover different intervals or populations, a user must be able to discover that difference while comparing them.

### Verify the desktop app’s own usage

Sample the local app process group asynchronously, counting the GUI and each app-owned helper once. Reuse an existing sampler where available. Keep app sampling independent of the selected host or foreground view. If a process list or inspector also shows this group, feed both displays the same sample, including the same CPU denominator, memory measure, units, and rounding. Per-core and whole-machine CPU percentages can both be valid and still give different answers for the same work.

Observe the header before the first sample, while an app helper is doing measurable work, and after it exits. Compare the header with the local group’s reading for the same update if the product exposes it. Switch to remote data or another view and verify that the header still updates for the local app. An unavailable sample needs an explicit placeholder, so a sampling failure cannot masquerade as zero usage.

Measure steady-state CPU and memory with user input idle while real samples arrive and the visible charts update at their normal cadence. Repeat with the detail pane closed under the same workload. Suspend expensive reads and rendering used only by the hidden pane. Keep collection needed for alerts, recorded history, or other visible views running. Trace several refreshes to confirm which reads stopped, then reopen the pane and check fresh detail and the continuity of any promised history.

## Show what is known

Keep expected fields in place as data arrives. Distinguish a measured zero, waiting for the first sample, an incomplete result, a stale observation, and an unavailable measurement. Give the reason for an unavailable value at its label and placeholder. Make the explanation reachable with keyboard or touch on platforms that support them. [Compare an unavailable field with a measured zero](../assets/unavailable-reading.png)

- For a remaining-quota bar, start with zero usage and verify the bar is full. Exhaust the allowance and verify it is empty. Label the quantity the bar encodes so its direction is clear. [Inspect the allowance before and after use](../assets/remaining-quota.png)
- For a warning threshold, exercise values just below, at, and just above the boundary. Include a cue beyond color.
- For inferred associations, distinguish confirmed and inferred matches where they appear. Show the basis and freshness of the inference. Try a known match and a plausible false match. When a setting affects resource use, preview the cost for the selected value and current environment and label it explicitly, for example “Estimated memory: ~80 MB.” Keep the estimate distinguishable from a measured reading.

## Preserve the chart the reference describes

Identify the question the graph answers and the visual features that carry it. Compare the mark type, series, units, legend, time granularity, and aggregation with the reference at the size users see. Check small views as well as expanded ones. For views of the same history, reuse the plot with an explicit scope and appropriate density. Leave enough room to distinguish the marks that matter in each view.

Size an annual activity grid to the available panel width so adjacent days can be distinguished and inspected. Give a companion trend enough space to show meaningful variation on its intended scale. At native display size, use a year with sparse weeks, two adjacent days of different activity, and a sustained peak. Verify that both days can be selected independently and that the peak is visible in the trend. At a narrow width, reflow the trend or allow the grid to scroll before shrinking cells beyond usable size.

A daily stacked area chart with an averaging control needs each series’ contribution by day. Weekly stacked bars could show the same grand total while hiding the day when usage changed. Check a day dominated by one series and a second day dominated by another. [Compare weekly aggregation with daily stacked contributions](../assets/daily-stacked-area.png) For opposing flows, preserve direction around a common zero and fill the reference areas to their baseline. [Compare a single filled history with opposing flows](../assets/single-and-directional-areas.png) Keep gridlines quieter than the data.

When averaging is available, distinguish the selected period’s raw value, the moving average, and the total over the visible range. Switching to a smoothed presentation should preserve a range total defined over the same underlying observations. Switching render styles should preserve the recorded history, selection timestamp, and available inspection resolution.

## Make the pointer, label, and detail agree

Use one time and value mapping for the plot, guide, marker, tooltip, and linked detail. For day-based inspection, point at two adjacent days with different values. The guide and tooltip must change together, and the stacked contributions must sum to the displayed total for each day. Check both ends of the plot.

If the design calls for a free-moving guide over bars, follow the pointer horizontally while reading the bucket it intersects. Place the marker where the guide meets that bucket’s value. Sweep across a bucket edge to check which value is reported.

When a chart selection shows a historical snapshot, keep its timestamp visible on the chart and in the heading of each dependent list. Include the date when the selection can cross days. Move the pointer away, let new live samples arrive, and verify that both labels still identify the selected observation and that the rows match it. Return to live mode and check that both surfaces resume together. Identify any command that acts on the current live object while the user inspects a snapshot.

## Exercise time passing in the actual view

Observe the first samples arriving, a partially filled history, and a full window rolling forward. Track a recognizable spike as it moves across the plot at a fixed scale. Its historical value should retain its shape. If display aggregation or smoothing is supported, check that it preserves genuine gaps and meaningful peaks. Watch both ends for a bar that vanishes or appears twice at a refresh boundary.

For regularly spaced bars, separate sampling cadence from painted spacing. Feed slightly jittered samples and a deliberate interruption. In the running view and its preview, check equal painted widths and gaps across ordinary samples and a visible gap for the interruption. Inspect the actual-size bars at the supported display scales. A clean preview with perfectly regular samples misses this defect. [Compare painted bar spacing, guide, and pause](../assets/live-bar-spacing.png)

Where current value and interval peak share a mark, drive readings such as 2, 8, and 3 inside one interval. After the fall the value must read 3 while the peak stays at 8. Advance into the next interval with a reading of 1 and check both restart at 1. Compare the painted mark with its numeric reading on each update. [Trace current and peak across the interval boundary](../assets/current-and-peak.png)

For event highlights, trigger one event, several overlapping events, an immediate burst, and opposing events. Check the intended accumulation and decay to neutral with a row selected. Its text, chart, and selection must remain recognizable at the strongest emphasis and throughout the fade.
