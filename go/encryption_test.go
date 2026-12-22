package gymog

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSaveAndLoadKeyInDataDirectory(t *testing.T) {
	dataDir := t.TempDir()
	const apiKey = "test-api-key"
	secret := []byte("test-secret")

	if err := SaveKey(apiKey, secret, dataDir); err != nil {
		t.Fatalf("SaveKey() error = %v", err)
	}
	if _, err := os.Stat(filepath.Join(dataDir, "key.dat")); err != nil {
		t.Fatalf("key.dat was not saved in data directory: %v", err)
	}

	got, err := LoadKey(secret, dataDir)
	if err != nil {
		t.Fatalf("LoadKey() error = %v", err)
	}
	if got != apiKey {
		t.Fatalf("LoadKey() = %q, want %q", got, apiKey)
	}
}
