package main

import (
	"crypto/rand"
	"errors"
	"slices"
)

// Ideas belong to the team. Only promotion creates a sized quarterly objective.
type Idea struct {
	ID          string          `json:"id"`
	Title       string          `json:"title"`
	Description string          `json:"description,omitempty"`
	Jira        string          `json:"jira"`
	Preferences map[string]bool `json:"preferences,omitempty"`
}

type IdeaEdit struct {
	Action      string `json:"action"`
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Jira        string `json:"jira"`
}

func (t *Team) ideaIndex(id string) int {
	return slices.IndexFunc(t.Ideas, func(i Idea) bool { return i.ID == id })
}

func (t *Team) editIdea(edit IdeaEdit, userID string) error {
	if edit.Action == "create" || edit.Action == "edit" {
		if !validText(edit.Title, 180) || !validDescription(edit.Description) || !validLink(edit.Jira) {
			return errors.New("Check the idea title, description (up to 4,000 characters) and Jira URL.")
		}
	}
	if edit.Action == "create" {
		t.Ideas = append(t.Ideas, Idea{ID: rand.Text(), Title: edit.Title, Description: edit.Description, Jira: edit.Jira})
		return nil
	}
	i := t.ideaIndex(edit.ID)
	if i < 0 {
		return errConflict
	}
	idea := &t.Ideas[i]
	switch edit.Action {
	case "edit":
		idea.Title, idea.Description, idea.Jira = edit.Title, edit.Description, edit.Jira
	case "remove":
		t.Ideas = slices.Delete(t.Ideas, i, i+1)
	case "prefer":
		if idea.Preferences == nil {
			idea.Preferences = make(map[string]bool)
		}
		idea.Preferences[userID] = true
	case "unprefer":
		delete(idea.Preferences, userID)
	default:
		return errors.New("Unknown idea action.")
	}
	return nil
}
