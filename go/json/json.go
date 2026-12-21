package json

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
)

func GetJSONValue(key string, path string) (any, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}

	var result map[string]any
	if err := json.Unmarshal(data, &result); err != nil {
		return nil, err
	}

	keys := strings.Split(key, ".")

	var current any = result

	for _, k := range keys {
		m, ok := current.(map[string]any)
		if !ok {
			return nil, fmt.Errorf("invalid path")
		}

		val, exists := m[k]
		if !exists {
			return nil, fmt.Errorf("key %q not found", k)
		}

		current = val
	}

	return current, nil
}

func CheckJSONKeyExists(key string, path string) (bool, error) {
	data, err := os.ReadFile(path)
	if err != nil && !os.IsNotExist(err) {
		return false, err
	}

	var result map[string]any
	if os.IsNotExist(err) {
		result = make(map[string]any)
	} else if err := json.Unmarshal(data, &result); err != nil {
		return false, err
	}

	keys := strings.Split(key, ".")
	currentMap := result

	for i, k := range keys {
		if i == len(keys)-1 {
			if _, exists := currentMap[k]; exists {
				return true, nil
			}
			currentMap[k] = make(map[string]any)
			break
		}

		nextMap, ok := currentMap[k].(map[string]any)
		if !ok {
			nextMap = make(map[string]any)
			currentMap[k] = nextMap
		}
		currentMap = nextMap
	}

	jsonData, err := json.MarshalIndent(result, "", "  ")
	if err != nil {
		return false, err
	}
	if err := os.WriteFile(path, jsonData, 0644); err != nil {
		return false, err
	}

	return false, nil
}

func AddJSONKeyValue(key string, value string, path string) error {
	var data map[string]any
	file, err := os.ReadFile(path)
	if err != nil {
		if !os.IsNotExist(err) {
			return err
		}
		data = make(map[string]any)
	} else {
		if err := json.Unmarshal(file, &data); err != nil {
			// If the file is empty or not valid json, start with a new map
			data = make(map[string]any)
		}
	}

	var jsonValue any = value
	trimmedValue := strings.TrimSpace(value)
	if len(trimmedValue) > 0 && (trimmedValue[0] == '{' || trimmedValue[0] == '[') && json.Valid([]byte(trimmedValue)) {
		if err := json.Unmarshal([]byte(trimmedValue), &jsonValue); err != nil {
			return err
		}
	}

	keys := strings.Split(key, ".")
	currentMap := data

	for i, k := range keys {
		if i == len(keys)-1 {
			currentMap[k] = jsonValue
		} else {
			if _, ok := currentMap[k]; !ok {
				currentMap[k] = make(map[string]any)
			}
			if nextMap, ok := currentMap[k].(map[string]any); ok {
				currentMap = nextMap
			} else {
				// This case handles if a key along the path is not a map.
				// We will overwrite it.
				newMap := make(map[string]any)
				currentMap[k] = newMap
				currentMap = newMap
			}
		}
	}

	jsonData, err := json.MarshalIndent(data, "", "  ")
	if err != nil {
		return err
	}

	return os.WriteFile(path, jsonData, 0644)
}

func EditJSONKeyValue(key string, value string, path string) error {
	file, err := os.ReadFile(path)
	if err != nil {
		return err
	}

	var data map[string]any
	if err := json.Unmarshal(file, &data); err != nil {
		return err
	}

	keys := strings.Split(key, ".")
	currentMap := data

	for i, k := range keys {
		if i == len(keys)-1 {
			if _, exists := currentMap[k]; !exists {
				return fmt.Errorf("key %q not found", k)
			}
			currentMap[k] = value
			break
		}

		nextMap, ok := currentMap[k].(map[string]any)
		if !ok {
			return fmt.Errorf("key %q not found", k)
		}
		currentMap = nextMap
	}

	jsonData, err := json.MarshalIndent(data, "", "  ")
	if err != nil {
		return err
	}

	return os.WriteFile(path, jsonData, 0644)
}

func DeleteJSONKey(key string, path string) error {
	file, err := os.ReadFile(path)
	if err != nil {
		return err
	}

	var data map[string]any
	if err := json.Unmarshal(file, &data); err != nil {
		return err
	}

	keys := strings.Split(key, ".")
	currentMap := data

	for i, k := range keys {
		if i == len(keys)-1 {
			if _, exists := currentMap[k]; !exists {
				return fmt.Errorf("key %q not found", k)
			}
			delete(currentMap, k)
			break
		}

		nextMap, ok := currentMap[k].(map[string]any)
		if !ok {
			return fmt.Errorf("key %q not found", k)
		}
		currentMap = nextMap
	}

	jsonData, err := json.MarshalIndent(data, "", "  ")
	if err != nil {
		return err
	}

	return os.WriteFile(path, jsonData, 0644)
}
