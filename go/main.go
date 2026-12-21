package gymog

import (
	stdjson "encoding/json"
	"fmt"
	json "gymog/json"
	"net/http"
	"os"
	"strconv"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

type Gymog struct {
	mu     sync.RWMutex
	path   string
	secret []byte
}

type UserDetails struct {
	Name   string  `json:"name"`
	Age    int     `json:"age"`
	Weight float64 `json:"weight"`
	APIKey string  `json:"api_key"`
}

func main() {
	gin.SetMode(gin.ReleaseMode)
	router := gin.Default()
	// Initialize the Gymog instance
	router.Static("/static", "../web/static")
	gymog := &Gymog{path: "./gymog.json", mu: sync.RWMutex{}, secret: []byte("gymlog-secret-key")}

	file, err := os.OpenFile(gymog.path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
	if err != nil {
		fmt.Println("Failed to create file:", err)
	}

	defer func(file *os.File) {
		err := file.Close()
		if err != nil {
			fmt.Println("Failed to close file:", err)
		}
	}(file)

	router.StaticFile("/", "../web/code.html")
	router.StaticFile("/favicon.svg", "../web/gymog.png")
	router.StaticFile("/gymog.json", gymog.path)
	router.POST("/user-details", gymog.postUserDetails)
	router.POST("/update-exercises-details/:date/:time", gymog.UpdateExercisesDetails)
	router.POST("/add-exercises-details", gymog.PostExercisesDetails)
	router.GET("/api-key-status", gymog.GetApiKeyStatus)
	router.GET("/export-data", gymog.ExportData)
	router.POST("/import-data", gymog.ImportData)

	go func() {
		_ = router.Run("127.0.0.1:8080")
	}()
	fmt.Println("Server is running on port 8080!")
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
	err = SaveKey(user.APIKey, g.secret)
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

	apiKey, err := LoadKey(g.secret)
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
	_, err := LoadKey(g.secret)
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
