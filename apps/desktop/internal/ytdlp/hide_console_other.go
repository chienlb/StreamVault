//go:build !windows

package ytdlp

import "os/exec"

func hideConsole(cmd *exec.Cmd) {}
