package main

import (
	"errors"
	"fmt"
	"math"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// A quarter is a snapshot. Later changes to the roster, estimates and priority
// order must not affect earlier plans. Array order is the objective priority.
type Team struct {
	Ideas     []Idea          `json:"ideas,omitempty"`
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	Revision  int64           `json:"revision"`
	UpdatedBy string          `json:"updatedBy"`
	Plans     map[string]Plan `json:"plans"`
}

type TimeBlock struct {
	Name   string  `json:"name"`
	Unit   string  `json:"unit"`
	Amount float64 `json:"amount"`
}

type Plan struct {
	Names        map[string]string `json:"names,omitempty"`
	Blocks       []TimeBlock       `json:"blocks"`
	Rankings     Rankings          `json:"rankings,omitempty"`
	Period       *Period           `json:"period,omitempty"`
	Sprints      float64           `json:"sprints"`
	Members      []Member          `json:"members"`
	Objectives   []Objective       `json:"objectives"`
	Dependencies []Dependency      `json:"dependencies"`
}

type Member struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Capacity float64 `json:"capacity"`
	Holidays float64 `json:"holidays"`
}

type Objective struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Sizing
	Jira        string `json:"jira"`
	Icon        string `json:"icon"`
	Description string `json:"description,omitempty"`
}

type Dependency struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	From  string `json:"from"`
	Sizing
	Status string `json:"status"`
}

var quarterKey = regexp.MustCompile(`^(19|20|21)[0-9]{2}-Q[1-4]$`)
var identifier = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)

func validText(text string, max int) bool {
	return text != "" && strings.TrimSpace(text) == text && utf8.RuneCountInString(text) <= max && strings.IndexFunc(text, unicode.IsControl) < 0
}

func validDescription(text string) bool {
	return utf8.RuneCountInString(text) <= 4000 && strings.IndexFunc(text, func(r rune) bool {
		return unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t'
	}) < 0
}

func validNumber(n, min, max float64) bool {
	return n >= min && n <= max && math.Abs(math.Round(n*100)-n*100) < 1e-8
}

func validLink(link string) bool {
	if link == "" {
		return true
	}
	u, err := url.Parse(link)
	return err == nil && validText(link, 2048) && (u.Scheme == "https" || u.Scheme == "http") && u.Hostname() != "" && u.User == nil
}

func (p Plan) validate() error {
	weeks, err := p.validatedWeeks()
	if err != nil {
		return err
	}
	if p.Members == nil || p.Objectives == nil || p.Dependencies == nil {
		return errors.New("A plan needs a roster, objectives and dependencies.")
	}
	ids := make(map[string]bool)
	checkID := func(id string) bool {
		if ids[id] || !identifier.MatchString(id) {
			return false
		}
		ids[id] = true
		return true
	}
	for _, block := range p.Blocks {
		if !validText(block.Name, 60) || !validNumber(block.Amount, 0, 10000) {
			return errors.New("Give each time block a name and a nonnegative amount with at most two decimals.")
		}
		switch block.Unit {
		case "percent":
			if block.Amount > 100 {
				return errors.New("A time block cannot exceed 100% of team capacity.")
			}
		case "people", "sprints":
		default:
			return errors.New("Measure blocked time in full-time people, a percentage or sprints.")
		}
	}
	for _, m := range p.Members {
		if !checkID(m.ID) || !validText(m.Name, 80) || !validNumber(m.Capacity, 0, 1) || !validNumber(m.Holidays, 0, weeks) {
			return errors.New("Check member names, capacity (0–1) and holiday weeks within the quarter.")
		}
	}
	for _, o := range p.Objectives {
		if !validDescription(o.Description) {
			return errors.New("Use up to 4,000 characters of plain text for the objective description.")
		}
		if !checkID(o.ID) || !validText(o.Title, 180) || !validNumber(o.Size, 0.01, 10000) || !validLink(o.Jira) || !identifier.MatchString(o.Icon) {
			return errors.New("Check objective titles, positive sprint sizes and Jira URLs.")
		}
	}
	for _, d := range p.Dependencies {
		if !checkID(d.ID) || !validText(d.Title, 180) || !validText(d.From, 80) || !validNumber(d.Size, 0.01, 10000) || (d.Status != "accepted" && d.Status != "pending" && d.Status != "refused") {
			return errors.New("Check each dependency's title, requesting team, size and decision.")
		}
	}
	return nil
}

func sampleTeam(now time.Time) Team {
	key := fmt.Sprintf("%d-Q%d", now.Year(), (now.Month()-1)/3+1)
	period := calendarPeriod(now)
	days, _ := period.days()
	return Team{ID: "platform", Name: "Platform Team", Revision: 1, UpdatedBy: "Sample data", Plans: map[string]Plan{
		key: {
			Period: period, Sprints: automaticSprints(days),
			Blocks: []TimeBlock{{"Interrupt / MRO", "people", 1}, {"Fun / Innovation", "percent", 10}},
			Members: []Member{
				{"m1", "Maya Chen", 1, 1}, {"m2", "Alex Rivera", 1, 0}, {"m3", "Sam Lee", 1, 2},
				{"m4", "Nina Patel", 1, 0}, {"m5", "Jordan Kim", 0.75, 0}, {"m6", "Theo Rossi", 0.5, 0},
			},
			Objectives: []Objective{
				{
					ID: "o1", Title: "Launch self-service onboarding", Sizing: Sizing{Size: 6}, Jira: "https://example.atlassian.net/browse/PLAT-142", Icon: "rocket",
					Description: "Let new teams create a workspace and invite teammates without a support ticket.\nTarget 80% of new teams completing setup in their first session.",
				},
				{
					ID: "o2", Title: "Reduce API latency by 40%", Sizing: Sizing{Size: 4}, Jira: "https://example.atlassian.net/browse/PLAT-138", Icon: "gauge",
					Description: "Bring p95 response time on the busiest API endpoints from 500 ms to 300 ms under peak traffic.",
				},
				{ID: "o3", Title: "Enable SSO for enterprise customers", Sizing: Sizing{Size: 5}, Jira: "https://example.atlassian.net/browse/PLAT-151", Icon: "shield"},
				{ID: "o4", Title: "Improve analytics dashboard", Sizing: Sizing{Size: 3}, Jira: "https://example.atlassian.net/browse/PLAT-127", Icon: "chart"},
				{ID: "o5", Title: "Automate deployment pipelines", Sizing: Sizing{Size: 4}, Jira: "https://example.atlassian.net/browse/PLAT-156", Icon: "workflow"},
				{ID: "o6", Title: "Migrate legacy billing service", Sizing: Sizing{Size: 5}, Jira: "https://example.atlassian.net/browse/PLAT-162", Icon: "database"},
				{ID: "o7", Title: "Build developer documentation hub", Sizing: Sizing{Size: 4}, Jira: "", Icon: "book"},
				{ID: "o8", Title: "Add AI-powered search", Sizing: Sizing{Size: 3}, Jira: "https://example.atlassian.net/browse/PLAT-169", Icon: "sparkles"},
			},
			Dependencies: []Dependency{
				{"d1", "Expose customer events API", "Growth", Sizing{Size: 3}, "accepted"},
				{"d2", "Support audit log export", "Security", Sizing{Size: 2}, "accepted"},
				{"d3", "Add usage metering webhooks", "Billing", Sizing{Size: 2}, "pending"},
			},
		},
	}}
}
