package main

import (
	"fmt"
	"html"
	"math"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	pingTarget   = "1.1.1.1:443"
	pingInterval = 5 * time.Second
	pingHistLen  = 40
	pingRows     = 8
)

// pingState is a running ping monitor in the style of the `pong` CLI. Probes
// are TCP connects (ICMP needs raw sockets, which the container lacks).
var pingState struct {
	sync.Mutex
	sent, recv int
	sum        float64
	min, max   float64
	last       float64   // -1 when the latest probe timed out
	hist       []float64 // last pingHistLen samples, -1 for a timeout
}

// samplePings probes the target forever, recording each result.
func samplePings() {
	for {
		start := time.Now()
		c, err := net.DialTimeout("tcp", pingTarget, 5*time.Second)
		if err != nil {
			recordPing(-1)
		} else {
			c.Close()
			recordPing(float64(time.Since(start).Microseconds()) / 1000)
		}
		time.Sleep(pingInterval)
	}
}

// recordPing folds one sample (milliseconds, or -1 for a timeout) into the state.
func recordPing(ms float64) {
	pingState.Lock()
	defer pingState.Unlock()
	pingState.sent++
	pingState.last = ms
	if ms >= 0 {
		pingState.recv++
		pingState.sum += ms
		if pingState.recv == 1 || ms < pingState.min {
			pingState.min = ms
		}
		if pingState.recv == 1 || ms > pingState.max {
			pingState.max = ms
		}
	}
	pingState.hist = append(pingState.hist, ms)
	if len(pingState.hist) > pingHistLen {
		pingState.hist = pingState.hist[1:]
	}
}

// healthPingHandler serves the monitor as a self-refreshing HTML page. No
// JavaScript: the meta refresh reloads it and the graph is plain coloured text.
// It is public: it only shows how far the server is from a public Cloudflare
// address, and viewing it triggers no probes (a background loop samples).
func healthPingHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Robots-Tag", "noindex")
	w.Write([]byte(renderPingPage()))
}

func renderPingPage() string {
	pingState.Lock()
	sent, recv := pingState.sent, pingState.recv
	sum, mn, mx, last := pingState.sum, pingState.min, pingState.max, pingState.last
	hist := append([]float64(nil), pingState.hist...)
	pingState.Unlock()

	loss, ok := 0, 100
	if sent > 0 {
		loss = (sent - recv) * 100 / sent
		ok = 100 - loss
	}

	status := fmt.Sprintf("%.3fms", last)
	if sent == 0 {
		status = "waiting for first probe"
	} else if last < 0 {
		status = "timeout"
	}
	dot := "🟢"
	switch {
	case ok < 90:
		dot = "🔴"
	case last > 150:
		dot = "🟡"
	}

	stats := "—ms / —ms / —ms"
	if recv > 0 {
		stats = fmt.Sprintf("%.1fms / %.1fms / %.1fms", mn, sum/float64(recv), mx)
	}

	const rule = "  ─────────────────────────────────────────────"
	var b strings.Builder
	fmt.Fprintf(&b, "<b>  pong → %s</b>\n%s\n", html.EscapeString(strings.Split(pingTarget, ":")[0]), rule)
	fmt.Fprintf(&b, "  status:     %s  %s\n", dot, status)
	fmt.Fprintf(&b, "  sent/recv:  %d / %d\n", sent, recv)
	fmt.Fprintf(&b, "  health:     %s  %d%%\n", healthBar(ok), ok)
	fmt.Fprintf(&b, "  loss:       %d%%\n", loss)
	fmt.Fprintf(&b, "  min/avg/max: %s\n%s\n", stats, rule)
	b.WriteString(pingGraph(hist))

	return fmt.Sprintf(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="%d">
<meta name="robots" content="noindex">
<title>pong</title>
<style>
body{margin:0;padding:16px;background:#0d1117;color:#c9d1d9}
pre{font:14px/1.25 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;margin:0;overflow-x:auto}
</style>
</head>
<body>
<pre>%s
  refreshes every %ds</pre>
</body>
</html>
`, int(pingInterval.Seconds()), b.String(), int(pingInterval.Seconds()))
}

// healthBar draws the 30-cell health bar, coloured like the CLI.
func healthBar(pct int) string {
	color := "#f85149"
	if pct >= 90 {
		color = "#3fb950"
	} else if pct >= 70 {
		color = "#d29922"
	}
	filled := pct * 30 / 100
	return fmt.Sprintf(`<span style="color:%s">%s%s</span>`,
		color, strings.Repeat("█", filled), strings.Repeat("░", 30-filled))
}

// pingGraph draws the latency history as rows of coloured block characters,
// scaled to the smallest step that fits the slowest sample.
func pingGraph(hist []float64) string {
	steps := []float64{50, 100, 200, 500, 1000, 2000, 5000, 10000}
	var peak float64
	for _, v := range hist {
		peak = math.Max(peak, v)
	}
	scale := steps[len(steps)-1]
	for i := len(steps) - 1; i >= 0; i-- {
		if steps[i] >= peak {
			scale = steps[i]
		}
	}

	blocks := []rune("▁▂▃▄▅▆▇█")
	var b strings.Builder
	for r := pingRows; r >= 1; r-- {
		label := "       "
		if r == pingRows {
			label = fmt.Sprintf("%5dms", int(scale))
		} else if r == 1 {
			label = "    0ms"
		}
		fmt.Fprintf(&b, "  %s │", label)
		for _, v := range hist {
			if v < 0 {
				if r == 1 {
					b.WriteString(`<span style="color:#f85149">✗</span>`)
				} else {
					b.WriteByte(' ')
				}
				continue
			}
			units := int(v/scale*pingRows*8 + 0.5)
			if units < 1 {
				units = 1
			}
			cell := units - (r-1)*8
			if cell > 8 {
				cell = 8
			}
			if cell <= 0 {
				b.WriteByte(' ')
				continue
			}
			fmt.Fprintf(&b, `<span style="color:%s">%c</span>`, latencyColor(v), blocks[cell-1])
		}
		b.WriteByte('\n')
	}
	return b.String()
}

// latencyColor maps a latency to green (<=10ms) through yellow to red (>=1.5s)
// on a log scale, matching the CLI's gradient.
func latencyColor(ms float64) string {
	t := 0.0
	if ms > 10 {
		t = math.Min(1, math.Log(ms/10)/math.Log(150))
	}
	h := 2 * (1 - t)
	cr, cg := 2-h, 1.0
	if h < 1 {
		cr, cg = 1, h
	}
	return fmt.Sprintf("rgb(%d,%d,0)", int(cr*230), int(cg*230))
}
