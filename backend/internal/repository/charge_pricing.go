package repository

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"unicode"
	"unicode/utf8"

	"teslamate-cyberui/internal/model"

	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

var (
	ErrPricingChanged  = errors.New("charge settings changed")
	ErrInvalidPricing  = errors.New("invalid charge settings")
	ErrPricingReadOnly = errors.New("read-only charge settings")
)

// These private tables are created transactionally on the first explicit
// save. Loading the dashboard and opening the editor require only SELECT.
// No foreign keys, triggers or writes on TeslaMate's tables.
const pricingSchema = `
CREATE TABLE IF NOT EXISTS cyberui_charge_fences (
	id BIGSERIAL PRIMARY KEY,
	name VARCHAR(64) NOT NULL,
	latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
	longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
	radius INTEGER NOT NULL CHECK (radius BETWEEN 20 AND 5000),
	price_per_kwh NUMERIC(8,4) CHECK (price_per_kwh >= 0)
);
CREATE TABLE IF NOT EXISTS cyberui_charge_costs (
	charge_id BIGINT PRIMARY KEY,
	cost NUMERIC(10,2) NOT NULL CHECK (cost >= 0)
);`

// A single projection for details, the list, daily/monthly totals and the
// dashboard. Probe the schema instead of caching a stale result across
// multiple instances or requiring a writable connection for reads.
func chargeSource(ctx context.Context, db sqlx.QueryerContext) (string, error) {
	var ready bool
	if err := sqlx.GetContext(ctx, db, &ready, `
		SELECT COALESCE(has_table_privilege(to_regclass('cyberui_charge_fences'), 'SELECT'), false)
		   AND COALESCE(has_table_privilege(to_regclass('cyberui_charge_costs'), 'SELECT'), false)`); err != nil {
		return "", err
	}
	if ready {
		return pricedCharges, nil
	}
	return rawCharges, nil
}

const chargeFields = `(SELECT cp.*, p.latitude AS station_lat, p.longitude AS station_lon,
	COALESCE(g.name, a.display_name, 'Unknown') AS source_location, `
const chargeJoins = ` FROM charging_processes cp
	LEFT JOIN addresses a ON cp.address_id = a.id
	LEFT JOIN geofences g ON cp.geofence_id = g.id
	LEFT JOIN positions p ON cp.position_id = p.id `

const rawCharges = chargeFields + `
	COALESCE(g.name, a.display_name, 'Unknown') AS place,
	cp.cost AS display_cost, NULL::text AS price_source,
	NULL::numeric AS session_cost, NULL::bigint AS fence_id,
	NULL::float8 AS fence_lat, NULL::float8 AS fence_lon, NULL::int AS radius,
	NULL::numeric AS price_per_kwh, NULL::float8 AS distance_m ` + chargeJoins + `) cp`

const billableEnergy = `CASE WHEN cp.charge_energy_used > 0 THEN cp.charge_energy_used
                            WHEN cp.charge_energy_added >= 0 THEN cp.charge_energy_added END`

// Use the recorded meter reading when possible, falling back to the energy
// added to the battery. Round each session before summing. Missing or active
// readings do not turn into a spurious free charge.
const pricedCharges = chargeFields + `
	COALESCE(f.name, g.name, a.display_name, 'Unknown') AS place,
	COALESCE(o.cost, cp.cost, calc.amount) AS display_cost,
	CASE WHEN o.cost IS NOT NULL THEN 'session'
	     WHEN cp.cost IS NULL AND calc.amount IS NOT NULL THEN 'fence' END AS price_source,
	o.cost AS session_cost, f.id AS fence_id, f.latitude AS fence_lat, f.longitude AS fence_lon,
	f.radius, f.price_per_kwh, f.distance_m ` + chargeJoins + `
	LEFT JOIN cyberui_charge_costs o ON o.charge_id = cp.id
	LEFT JOIN LATERAL (
		SELECT nearby.* FROM (
			SELECT z.*, 12742000 * ASIN(SQRT(LEAST(1.0,
				POWER(SIN(RADIANS(z.latitude - p.latitude) / 2), 2) +
				COS(RADIANS(p.latitude::float8)) * COS(RADIANS(z.latitude)) *
				POWER(SIN(RADIANS(z.longitude - p.longitude) / 2), 2)))) AS distance_m
			FROM cyberui_charge_fences z
			WHERE p.latitude BETWEEN -90 AND 90 AND p.longitude BETWEEN -180 AND 180
			  AND (p.latitude <> 0 OR p.longitude <> 0)
			  AND ABS(z.latitude - p.latitude) <= z.radius / 111000.0
		) nearby WHERE nearby.distance_m <= nearby.radius
		ORDER BY nearby.distance_m, nearby.radius, nearby.id LIMIT 1
	) f ON true
	LEFT JOIN LATERAL (
		SELECT CASE WHEN cp.end_date IS NOT NULL THEN
			ROUND(f.price_per_kwh * (` + billableEnergy + `)::numeric, 2)
		END AS amount
	) calc ON true
) cp`

func (r *chargeRepository) GetPricing(ctx context.Context, id int64) (*model.ChargePricing, error) {
	source, err := chargeSource(ctx, r.db)
	if err != nil {
		return nil, err
	}
	return loadPricing(ctx, r.db, id, source)
}

func loadPricing(ctx context.Context, db sqlx.QueryerContext, id int64, source string) (*model.ChargePricing, error) {
	row := db.QueryRowxContext(ctx, `
		SELECT cp.source_location, cp.station_lat, cp.station_lon, cp.cost, cp.session_cost, cp.end_date IS NULL,
			cp.fence_id, cp.place, cp.fence_lat, cp.fence_lon, cp.radius, cp.price_per_kwh, cp.distance_m,
			CASE WHEN cp.end_date IS NOT NULL THEN `+billableEnergy+` END,
			(cp.end_date IS NOT NULL AND COALESCE(cp.charge_energy_used,0)>0)
		FROM `+source+` WHERE cp.id=$1`, id)
	var p model.ChargePricing
	var fenceID *int64
	var lat, lon, distance, price *float64
	var radius *int
	var name string
	if err := row.Scan(&p.SourceLocation, &p.Latitude, &p.Longitude, &p.OriginalCost, &p.SessionCost, &p.Active,
		&fenceID, &name, &lat, &lon, &radius, &price, &distance, &p.BillableEnergy, &p.Metered); err != nil {
		return nil, err
	}
	if p.Latitude == nil || p.Longitude == nil ||
		!(math.Abs(*p.Latitude) <= 90 && math.Abs(*p.Longitude) <= 180) ||
		(*p.Latitude == 0 && *p.Longitude == 0) {
		p.Latitude, p.Longitude = nil, nil
	}
	if fenceID != nil {
		p.Fence = &model.ChargeFence{
			ID: *fenceID, Latitude: *lat, Longitude: *lon, DistanceMeters: *distance,
			ChargeFenceInput: model.ChargeFenceInput{Name: name, Radius: *radius, PricePerKWh: price},
		}
	}
	// Reject stale forms, including a form opened before a different device
	// created an overlapping fence or a charge completed.
	data, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	p.Revision = fmt.Sprintf("%x", sha256.Sum256(fmt.Appendf(nil, "%d:%s", id, data)))
	return &p, nil
}

func validAmount(value *float64, scale, limit float64) bool {
	if value == nil {
		return true
	}
	n := *value
	return n >= 0 && n < limit && math.Round(n*scale)/scale == n
}

func validChange(c model.PricingChange) bool {
	if c.Revision == "" || (c.Fence == nil && !c.RemoveFence && c.SessionCost == nil && !c.ClearSessionCost) ||
		(c.ClearSessionCost && c.SessionCost != nil) || !validAmount(c.SessionCost, 100, 1e8) {
		return false
	}
	if f := c.Fence; f != nil {
		name := strings.TrimSpace(f.Name)
		return !c.RemoveFence && name != "" && utf8.RuneCountInString(name) <= 64 &&
			strings.IndexFunc(f.Name, unicode.IsControl) < 0 && f.Radius >= 20 && f.Radius <= 5000 &&
			validAmount(f.PricePerKWh, 1e4, 1e4)
	}
	return true
}

func (r *chargeRepository) SavePricing(ctx context.Context, id int64, change model.PricingChange) (*model.ChargePricing, error) {
	if !validChange(change) {
		return nil, ErrInvalidPricing
	}
	result, err := r.savePricing(ctx, id, change)
	var pg *pq.Error
	if errors.As(err, &pg) && (pg.Code == "42501" || pg.Code == "25006") {
		return nil, ErrPricingReadOnly
	}
	return result, err
}

func (r *chargeRepository) savePricing(ctx context.Context, id int64, change model.PricingChange) (*model.ChargePricing, error) {
	tx, err := r.db.BeginTxx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	// Serialize rare configuration edits across servers, without locking a
	// charging process that TeslaMate may still be recording.
	if _, err = tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(18756347, 1)`); err != nil {
		return nil, err
	}
	source, err := chargeSource(ctx, tx)
	if err != nil {
		return nil, err
	}
	current, err := loadPricing(ctx, tx, id, source)
	if err != nil {
		return nil, err
	}
	if change.Revision != current.Revision {
		return nil, ErrPricingChanged
	}
	if current.Active && change.SessionCost != nil {
		return nil, ErrInvalidPricing
	}
	if source == rawCharges {
		if _, err = tx.ExecContext(ctx, pricingSchema); err != nil {
			return nil, err
		}
	}
	switch f := change.Fence; {
	case change.RemoveFence:
		if current.Fence == nil {
			return nil, ErrInvalidPricing
		}
		_, err = tx.ExecContext(ctx, `DELETE FROM cyberui_charge_fences WHERE id=$1`, current.Fence.ID)
	case f != nil && current.Fence != nil:
		if float64(f.Radius) < current.Fence.DistanceMeters {
			return nil, ErrInvalidPricing
		}
		_, err = tx.ExecContext(ctx, `UPDATE cyberui_charge_fences SET name=$1,radius=$2,price_per_kwh=$3 WHERE id=$4`,
			strings.TrimSpace(f.Name), f.Radius, f.PricePerKWh, current.Fence.ID)
	case f != nil:
		if current.Latitude == nil || current.Longitude == nil {
			return nil, ErrInvalidPricing
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO cyberui_charge_fences(name,radius,price_per_kwh,latitude,longitude)
			VALUES ($1,$2,$3,$4,$5)`, strings.TrimSpace(f.Name), f.Radius, f.PricePerKWh, current.Latitude, current.Longitude)
	}
	if err != nil {
		return nil, err
	}
	if change.ClearSessionCost {
		_, err = tx.ExecContext(ctx, `DELETE FROM cyberui_charge_costs WHERE charge_id=$1`, id)
	} else if change.SessionCost != nil {
		_, err = tx.ExecContext(ctx, `INSERT INTO cyberui_charge_costs(charge_id,cost) VALUES ($1,$2)
			ON CONFLICT (charge_id) DO UPDATE SET cost=EXCLUDED.cost`, id, change.SessionCost)
	}
	if err != nil {
		return nil, err
	}
	updated, err := loadPricing(ctx, tx, id, pricedCharges)
	if err != nil {
		return nil, err
	}
	return updated, tx.Commit()
}
