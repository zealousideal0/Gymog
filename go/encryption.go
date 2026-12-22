package gymog

import (
	"encoding/base64"
	"os"
	"path/filepath"
)

func xor(data []byte, secret []byte) []byte {
	out := make([]byte, len(data))
	for i, b := range data {
		out[i] = b ^ secret[i%len(secret)]
	}
	return out
}

func SaveKey(apiKey string, secret []byte, baseDir string) error {
	enc := base64.StdEncoding.EncodeToString(xor([]byte(apiKey), secret))
	return os.WriteFile(filepath.Join(baseDir, "key.dat"), []byte(enc), 0600)
}

func LoadKey(secret []byte, baseDir string) (string, error) {
	raw, err := os.ReadFile(filepath.Join(baseDir, "key.dat"))
	if err != nil {
		return "", err
	}
	data, err := base64.StdEncoding.DecodeString(string(raw))
	if err != nil {
		return "", err
	}
	return string(xor(data, secret)), nil
}
