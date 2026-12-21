package json

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestCheckJSONKeyExists(t *testing.T) {
	path := filepath.Join(t.TempDir(), "data.json")
	if err := os.WriteFile(path, []byte(`{"user":{"name":"Ada","middle":null},"count":1}`), 0600); err != nil {
		t.Fatal(err)
	}

	tests := []struct {
		key      string
		expected bool
	}{
		{key: "user.name", expected: true},
		{key: "user.middle", expected: true},
		{key: "user.missing", expected: false},
		{key: "count.child", expected: false},
	}

	for _, test := range tests {
		t.Run(test.key, func(t *testing.T) {
			exists, err := CheckJSONKeyExists(test.key, path)
			if err != nil {
				t.Fatal(err)
			}
			if exists != test.expected {
				t.Errorf("CheckJSONKeyExists(%q) = %t, want %t", test.key, exists, test.expected)
			}
			if !test.expected {
				exists, err = CheckJSONKeyExists(test.key, path)
				if err != nil {
					t.Fatal(err)
				}
				if !exists {
					t.Errorf("CheckJSONKeyExists(%q) = false after creating the key, want true", test.key)
				}
			}
		})
	}
}

func TestAddJSONKeyValueParsesObjectsAndArrays(t *testing.T) {
	path := filepath.Join(t.TempDir(), "data.json")
	tests := []struct {
		key   string
		value string
		want  any
	}{
		{key: "object", value: `{"enabled":true}`, want: map[string]any{"enabled": true}},
		{key: "array", value: `[1,"two"]`, want: []any{float64(1), "two"}},
		{key: "number", value: "123", want: "123"},
		{key: "text", value: "hello", want: "hello"},
	}

	for _, test := range tests {
		if err := AddJSONKeyValue(test.key, test.value, path); err != nil {
			t.Fatal(err)
		}
		got, err := GetJSONValue(test.key, path)
		if err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(got, test.want) {
			t.Errorf("GetJSONValue(%q) = %#v, want %#v", test.key, got, test.want)
		}
	}
}
