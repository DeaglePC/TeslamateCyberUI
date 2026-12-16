package model

// ChargePricing is the editable CyberUI overlay for one charge. A null cost
// means unknown, whereas an explicit zero means the charge was free.
type ChargePricing struct {
	Revision       string       `json:"revision"`
	SourceLocation string       `json:"sourceLocation"`
	Latitude       *float64     `json:"latitude"`
	Longitude      *float64     `json:"longitude"`
	OriginalCost   *float64     `json:"originalCost"`
	BillableEnergy *float64     `json:"billableEnergy"`
	Metered        bool         `json:"metered"`
	SessionCost    *float64     `json:"sessionCost"`
	Fence          *ChargeFence `json:"fence"`
	Active         bool         `json:"active"`
}

type ChargeFence struct {
	ID             int64   `json:"id"`
	Latitude       float64 `json:"latitude"`
	Longitude      float64 `json:"longitude"`
	DistanceMeters float64 `json:"distanceMeters"`
	ChargeFenceInput
}

type ChargeFenceInput struct {
	Name        string   `json:"name"`
	Radius      int      `json:"radius"`
	PricePerKWh *float64 `json:"pricePerKwh"`
}

// Centers, fence IDs and TeslaMate fees always come from the database.
// Fields omitted from a change must not remove a previously saved value.
type PricingChange struct {
	Revision         string            `json:"revision"`
	Fence            *ChargeFenceInput `json:"fence,omitempty"`
	RemoveFence      bool              `json:"removeFence,omitempty"`
	SessionCost      *float64          `json:"sessionCost,omitempty"`
	ClearSessionCost bool              `json:"clearSessionCost,omitempty"`
}
