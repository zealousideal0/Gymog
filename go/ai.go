package gymog

import (
	"context"
	"fmt"
	"time"

	"google.golang.org/genai"
)

var sysInstructions = `You are a workout log parser. Convert the user's raw workout note into a single valid JSON object.

Rules:
- Return ONLY raw JSON. Do not include markdown code fences, explanations, or extra text.
- Use the provided current date and time if the user does not specify them.
- For each exercise, extract its full name, all sets (with weight and reps as strings), and any notes.
- If the user mentions any additional parameter that does not fit into standard fields (e.g., incline angle, RPE, rest time, tempo, beltless/equipped, grip, machine stack pin, pain/discomfort), set "has_extra": true and include those key-value pairs inside "params". Otherwise set "has_extra": false and "params": {}.
- Keep all keys in snake_case.

Output Schema:
{
	  "time": "HH:MM",
	  "exercises": [
		{
		  "name": "string",
		  "sets": [
			{
			  "weight": "string",
			  "reps": "string"
			}
		  ],
		  "notes": "string",
		  "extra": {
			"has_extra": false,
			"params": {}
		  }
		}
	  ]
}`

func MakeRequest(ctx context.Context, userInput string, apiKey string, curTime time.Time) string {
	curDate := curTime.Format("2006-01-02")
	curHour := curTime.Format("15:04")

	prompt := fmt.Sprintf(`
						Current date: %s
						Current time: %s
						
						User input:
						%s
						
						%s`, curDate, curHour, userInput, sysInstructions)

	client, err := genai.NewClient(ctx, &genai.ClientConfig{
		APIKey: apiKey,
	})

	if err != nil {
		panic(err)
	}

	config := &genai.GenerateContentConfig{
		ResponseMIMEType: "application/json",
		SystemInstruction: genai.NewContentFromText(
			sysInstructions,
			genai.RoleUser,
		)}

	resp, err := client.Models.GenerateContent(ctx, "gemini-3.1-flash-lite", genai.Text(prompt), config)
	if err != nil {
		panic(err)
	}

	return resp.Text()

}
