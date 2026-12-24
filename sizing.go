package main

import (
	"errors"
	"math"
)

// Size is the effective sprint cost used throughout the planner. Existing
// snapshots with just a size keep it until the first estimate is submitted.
type Sizing struct {
	Size      float64            `json:"size"`
	Estimates map[string]float64 `json:"estimates,omitempty"`
	Override  *float64           `json:"override,omitempty"`
}

// Only the authenticated user's own estimate can be written. Omitting either
// field leaves it alone, including when a second user estimates during an override.
type SizingEdit struct {
	ID            string   `json:"id"`
	Estimate      *float64 `json:"estimate,omitempty"`
	Override      *float64 `json:"override,omitempty"`
	ClearOverride bool     `json:"clearOverride,omitempty"`
}

func (s *Sizing) apply(edit SizingEdit, username string) error {
	if edit.Override != nil && edit.ClearOverride {
		return errors.New("Choose either a manual size or the team average.")
	}
	for _, v := range []*float64{edit.Estimate, edit.Override} {
		if v != nil && !validNumber(*v, .01, 10000) {
			return errors.New("Enter a positive sprint value with at most two decimal places.")
		}
	}
	if edit.Estimate != nil {
		if s.Estimates == nil {
			s.Estimates = make(map[string]float64)
		}
		s.Estimates[username] = *edit.Estimate
	}
	if edit.ClearOverride || edit.Override != nil {
		s.Override = edit.Override
	}
	if s.Override != nil {
		s.Size = *s.Override
		return nil
	}
	if len(s.Estimates) == 0 {
		return errors.New("Enter an estimate before switching to the average.")
	}
	// Sum hundredths before rounding once. Ties round up, with a minimum
	// of half a sprint so a positive estimate never becomes free work.
	var sum int64
	for _, value := range s.Estimates {
		sum += int64(math.Round(value * 100))
	}
	n := int64(len(s.Estimates))
	s.Size = float64(max(1, (sum+25*n)/(50*n))) / 2
	return nil
}

func (p Plan) sizes() map[string]*Sizing {
	sizes := make(map[string]*Sizing, len(p.Objectives)+len(p.Dependencies))
	for i := range p.Objectives {
		o := &p.Objectives[i]
		sizes[o.ID] = &o.Sizing
	}
	for i := range p.Dependencies {
		d := &p.Dependencies[i]
		sizes[d.ID] = &d.Sizing
	}
	return sizes
}

// Whole-plan updates cannot replace or forge another user's estimates.
func (p Plan) reconcileSizes(previous Plan, edit *SizingEdit, username string) error {
	prior := previous.sizes()
	current := p.sizes()
	for id, s := range current {
		if saved, ok := prior[id]; ok {
			*s = *saved
		} else {
			// A new item starts with its creator's estimate, even if copied
			// from a different quarter. Never import another quarter's votes.
			first := s.Size
			*s = Sizing{}
			if err := s.apply(SizingEdit{Estimate: &first}, username); err != nil {
				return err
			}
		}
	}
	if edit != nil {
		target := current[edit.ID]
		if target == nil {
			return errors.New("This item does not exist in the selected quarter.")
		}
		return target.apply(*edit, username)
	}
	return nil
}
