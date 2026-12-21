// Build with -H windowsgui. The embedded release is extracted per run, under the current user.
package main

import (
	"archive/zip"
	"bufio"
	"bytes"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

//go:embed kit.zip
var kit []byte
var user = syscall.NewLazyDLL("user32.dll")

type target struct {
	Key, Path, Version string
	Existing, Helper   bool
}

func ask(text string, flags uintptr) uintptr {
	result, _, _ := user.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(syscall.StringToUTF16Ptr(text))), uintptr(unsafe.Pointer(syscall.StringToUTF16Ptr("T3DotCode Setup"))), flags)
	return result
}
func unpack(dir string) error {
	archive, err := zip.NewReader(bytes.NewReader(kit), int64(len(kit)))
	if err != nil {
		return err
	}
	for _, entry := range archive.File {
		if !filepath.IsLocal(entry.Name) {
			return errors.New("Invalid installer archive")
		}
		if entry.FileInfo().IsDir() {
			continue
		}
		file := filepath.Join(dir, entry.Name)
		if err := os.MkdirAll(filepath.Dir(file), 0700); err != nil {
			return err
		}
		in, err := entry.Open()
		if err != nil {
			return err
		}
		data, err := io.ReadAll(in)
		in.Close()
		if err != nil {
			return err
		}
		if err = os.WriteFile(file, data, 0600); err != nil {
			return err
		}
	}
	return nil
}
func run(dir string, app *target, updates bool) ([]string, error) {
	arg := "--native-list"
	status := "Finding T3 Code..."
	if app != nil {
		arg = "--native"
		status = "Preparing T3DotCode..."
	}
	cmd := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "System32", "cmd.exe"), "/d", "/c", "T3DotCode.cmd", arg)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	cmd.Dir = dir
	if app != nil {
		cmd.Env = append(os.Environ(), "T3DOT_TARGET="+app.Key, "T3DOT_VERSION="+app.Version, "T3DOT_UPDATER="+map[bool]string{true: "yes", false: "no"}[updates])
	}
	output, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	cmd.Stderr = cmd.Stdout
	if err = cmd.Start(); err != nil {
		return nil, err
	}
	// Use a native, non-interactive status window. No console selection can stop the download.
	w, _, _ := user.NewProc("GetSystemMetrics").Call(0)
	h, _, _ := user.NewProc("GetSystemMetrics").Call(1)
	panel, _, _ := user.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(syscall.StringToUTF16Ptr("STATIC"))), uintptr(unsafe.Pointer(syscall.StringToUTF16Ptr(status))), 0x90C00201, (w-460)/2, (h-110)/2, 460, 110, 0, 0, 0, 0)
	defer user.NewProc("DestroyWindow").Call(panel)
	show := func(s string) {
		user.NewProc("SetWindowTextW").Call(panel, uintptr(unsafe.Pointer(syscall.StringToUTF16Ptr(s))))
		user.NewProc("UpdateWindow").Call(panel)
	}
	show(status)
	lines := []string{}
	scan := bufio.NewScanner(output)
	scan.Buffer(make([]byte, 4096), 1024*1024)
	updatesCh := make(chan string, 16)
	go func() {
		defer close(updatesCh)
		for scan.Scan() {
			updatesCh <- strings.TrimSpace(scan.Text())
		}
		if scan.Err() != nil {
			io.Copy(io.Discard, output)
		}
	}()
	ticker := time.NewTicker(50 * time.Millisecond)
	defer ticker.Stop()
	var msg [8]uintptr
loop:
	for {
		select {
		case <-ticker.C:
			for {
				ok, _, _ := user.NewProc("PeekMessageW").Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0, 1)
				if ok == 0 {
					break
				}
				user.NewProc("DispatchMessageW").Call(uintptr(unsafe.Pointer(&msg)))
			}
		case line, ok := <-updatesCh:
			if !ok {
				break loop
			}
			if strings.HasPrefix(line, "T3APP ") || strings.HasPrefix(line, "T3DONE ") {
				lines = append(lines, line)
			}
			if strings.HasPrefix(line, "Downloading") || strings.HasPrefix(line, "Checking") || strings.HasPrefix(line, "Building") || strings.HasPrefix(line, "Preparing") {
				show(line)
			}
			if strings.HasPrefix(line, "Setup failed.") {
				status = line
			}
		}
	}
	if err = cmd.Wait(); err != nil {
		if !strings.HasPrefix(status, "Setup failed.") {
			status = "Could not complete setup. Check the download and try again."
		}
		return nil, errors.New(status)
	}
	return lines, scan.Err()
}
func install() error {
	dir, err := os.MkdirTemp("", "T3DotCode-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	if err = unpack(dir); err != nil {
		return err
	}
	list, err := run(dir, nil, false)
	if err != nil {
		return err
	}
	if len(list) == 0 {
		return errors.New("Install a compatible T3 Code desktop app first.")
	}
	for _, line := range list {
		var app target
		if err = json.Unmarshal([]byte(strings.TrimPrefix(line, "T3APP ")), &app); err != nil {
			return err
		}
		choice := ask("Install T3DotCode for "+app.Version+"?\n\n"+app.Path+"\n\nChoose No to skip this installation.", 3|32)
		if choice == 2 {
			return nil
		}
		if choice != 6 {
			continue
		}
		updates := !app.Helper && ask("Enable in-app updates? This runs a local background helper at sign-in.", 4|32) == 6
		result, err := run(dir, &app, updates)
		if err != nil {
			return err
		}
		for _, line := range result {
			if folder, ok := strings.CutPrefix(line, "T3DONE "); ok {
				if ask("T3DotCode is installed. In T3 Code choose View → Use Custom Frontend and select this folder. Review the trust prompt.\n\n"+folder+"\n\nOpen the folder in Explorer?", 4|64) == 6 {
					return exec.Command(filepath.Join(os.Getenv("SystemRoot"), "explorer.exe"), folder).Start()
				}
				return nil
			}
		}
		return fmt.Errorf("No installation path returned")
	}
	return nil
}
func main() {
	runtime.LockOSThread()
	if err := install(); err != nil {
		ask(err.Error(), 16)
		os.Exit(1)
	}
}
