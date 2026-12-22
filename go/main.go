package gymog

import (
	"embed"
	stdjson "encoding/json"
	"fmt"
	json "gymog/json"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

type Gymog struct {
	mu      sync.RWMutex
	path    string
	secret  []byte
	baseDir string
}

type UserDetails struct {
	Name   string  `json:"name"`
	Age    int     `json:"age"`
	Weight float64 `json:"weight"`
	APIKey string  `json:"api_key"`
}

//go:embed web
var webFiles embed.FS

func main() {
	StartServer("./data")
}

func StartServer(dataDir string) {
	gin.SetMode(gin.ReleaseMode)
	router := gin.Default()

	// Ensure dataDir exists and put gymog.json inside it
	if err := os.MkdirAll(dataDir, 0755); err != nil {
		fmt.Println("Failed to create data dir:", err)
	}
	jsonPath := filepath.Join(dataDir, "gymog.json")

	gymog := &Gymog{
		path:    jsonPath,
		baseDir: dataDir,
		mu:      sync.RWMutex{},
		secret:  []byte("gymlog-secret-key"),
	}

	// Create gymog.json only if it doesn't exist yet (safe close)
	file, err := os.OpenFile(gymog.path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
	if err != nil {
		if !os.IsExist(err) {
			fmt.Println("Failed to create file:", err)
		}
	} else {
		if err := file.Close(); err != nil {
			fmt.Println("Failed to close file:", err)
		}
	}

	// Serve /static from embedded web/static
	staticSub, err := fs.Sub(webFiles, "web/static")
	if err != nil {
		fmt.Println("Failed to load embedded static files:", err)
	} else {
		router.StaticFS("/static", http.FS(staticSub))
	}

	// Serve / and /favicon.svg from embedded web/
	router.GET("/", func(c *gin.Context) {
		data, err := webFiles.ReadFile("web/code.html")
		if err != nil {
			c.String(http.StatusInternalServerError, "Failed to load code.html")
			return
		}
		c.Data(http.StatusOK, "text/html; charset=utf-8", data)
	})

	router.GET("/favicon.svg", func(c *gin.Context) {
		data, err := webFiles.ReadFile("web/gymog.png")
		if err != nil {
			c.Status(http.StatusNotFound)
			return
		}
		c.Data(http.StatusOK, "image/png", data)
	})

	// Serve writable gymog.json from dataDir
	router.StaticFile("/gymog.json", gymog.path)

	router.POST("/user-details", gymog.postUserDetails)
	router.POST("/update-exercises-details/:date/:time", gymog.UpdateExercisesDetails)
	router.POST("/add-exercises-details", gymog.PostExercisesDetails)
	router.GET("/api-key-status", gymog.GetApiKeyStatus)
	router.GET("/export-data", gymog.ExportData)
	router.POST("/import-data", gymog.ImportData)

	fmt.Println("Server is running on port 8080!")
	// Blocking call (MainActivity already runs StartServer in a background Thread)
	if err := router.Run("127.0.0.1:8080"); err != nil {
		fmt.Println("Server failed:", err)
	}
}

func (g *Gymog) postUserDetails(c *gin.Context) {
	var user UserDetails

	if err := c.BindJSON(&user); err != nil {
		fmt.Println("Failed to parse request:", err)
		c.JSON(http.StatusBadRequest, gin.H{"error": "Bad Request"})
		return
	}

	g.mu.Lock()
	defer g.mu.Unlock()
	err := json.AddJSONKeyValue("user.name", user.Name, g.path)
	if err != nil {
		return
	}
	err = json.AddJSONKeyValue("user.age", strconv.Itoa(user.Age), g.path)
	if err != nil {
		return
	}
	err = json.AddJSONKeyValue("user.weight", strconv.FormatFloat(user.Weight, 'f', -1, 64), g.path)
	if err != nil {
		return
	}
	err = SaveKey(user.APIKey, g.secret, g.baseDir)
	if err != nil {
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "User details saved successfully"})
}

func (g *Gymog) PostExercisesDetails(c *gin.Context) {
	type Log struct {
		Log string `json:"log"`
	}
	var log Log
	if err := c.BindJSON(&log); err != nil {
		fmt.Println("Failed to parse request:", err)
		c.JSON(http.StatusBadRequest, gin.H{"error": "Bad Request"})
		return
	}

	apiKey, err := LoadKey(g.secret, g.baseDir)
	if err != nil {
		fmt.Println("Failed to load API key:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Internal Server Error"})
		return
	}

	curTime := time.Now()
	result := MakeRequest(c.Request.Context(), log.Log, apiKey, curTime)
	if result == "" {
		fmt.Println("Failed to make request")
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Internal Server Error"})
		return
	}

	var parsed struct {
		Time      string               `json:"time"`
		Exercises []stdjson.RawMessage `json:"exercises"`
	}
	if err := stdjson.Unmarshal([]byte(result), &parsed); err != nil || parsed.Time == "" || parsed.Exercises == nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": "AI returned invalid workout data"})
		return
	}
	if _, err := time.Parse("15:04", parsed.Time); err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": "AI returned an invalid workout time"})
		return
	}

	date := curTime.Format("2006-01-02")
	err = json.AddJSONKeyValue("dates."+date+"."+parsed.Time, result, g.path)
	if err != nil {
		fmt.Println("Failed to add JSON key-value:", err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"date": date, "time": parsed.Time, "exercises": parsed.Exercises})
}

func (g *Gymog) UpdateExercisesDetails(c *gin.Context) {
	date := c.Param("date")
	time1 := c.Param("time")

	raw, err := c.GetRawData()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "failed to read body"})
		return
	}

	err = json.AddJSONKeyValue("dates."+date+"."+time1, string(raw), g.path)
	if err != nil {
		fmt.Println("Failed to add JSON key-value:", err)
		return
	}
	c.JSON(http.StatusOK, gin.H{})
}

func (g *Gymog) GetApiKeyStatus(c *gin.Context) {
	_, err := LoadKey(g.secret, g.baseDir)
	if err != nil {
		fmt.Println("Failed to load API key:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Internal Server Error"})
		return
	}

	c.JSON(http.StatusOK, gin.H{})
}

func (g *Gymog) ExportData(c *gin.Context) {
	_, err := os.ReadFile(g.path)
	if err != nil {
		fmt.Println("Failed to read data:", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Internal Server Error"})
		return
	}

	c.FileAttachment(g.path, "gymog.json")
}

func (g *Gymog) ImportData(c *gin.Context) {
	file, err := c.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "failed to get file"})
		return
	}

	err = c.SaveUploadedFile(file, g.path)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to save file"})
		return
	}

	c.JSON(http.StatusOK, gin.H{})
}
