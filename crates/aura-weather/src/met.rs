//! Fetch weather from api.met.no (MET Norway Locationforecast 2.0 compact).
//! No API key required. User-Agent is mandatory per MET ToS.

use crate::model::{HourlyPoint, WeatherForecast, WeatherSymbol};
use anyhow::{anyhow, Result};
use serde::Deserialize;
use tracing::debug;

const MET_URL: &str = "https://api.met.no/weatherapi/locationforecast/2.0/compact";
const USER_AGENT: &str = "aurastage/0.1 contact:aurastage@proton.me";

#[derive(Deserialize)]
struct MetResponse {
    properties: Properties,
}

#[derive(Deserialize)]
struct Properties {
    timeseries: Vec<Timeseries>,
}

#[derive(Deserialize)]
struct Timeseries {
    #[allow(dead_code)]
    time: String,
    data: TimeseriesData,
}

#[derive(Deserialize)]
struct TimeseriesData {
    instant: Instant,
    #[serde(rename = "next_1_hours")]
    next_1_hours: Option<Next1Hours>,
}

#[derive(Deserialize)]
struct Instant {
    details: InstantDetails,
}

#[derive(Deserialize)]
struct InstantDetails {
    air_temperature: f64,
    #[serde(default)]
    #[allow(dead_code)]
    precipitation_amount: f64,
}

#[derive(Deserialize)]
struct Next1Hours {
    summary: Summary,
    details: Next1HoursDetails,
}

#[derive(Deserialize)]
struct Summary {
    symbol_code: String,
}

#[derive(Deserialize)]
struct Next1HoursDetails {
    #[serde(default)]
    precipitation_amount: f64,
}

pub async fn fetch_weather(client: &reqwest::Client, lat: f64, lon: f64) -> Result<WeatherForecast> {
    if !lat.is_finite() || !lon.is_finite() || !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) {
        return Err(anyhow!("invalid coordinates: lat={lat}, lon={lon}"));
    }
    let url = format!("{}?lat={:.2}&lon={:.2}", MET_URL, lat, lon);
    debug!(url = %url, "Fetching weather");

    let resp = client
        .get(&url)
        .timeout(std::time::Duration::from_secs(10))
        .header("User-Agent", USER_AGENT)
        .send()
        .await
        .map_err(|e| anyhow!("weather fetch: {e}"))?;

    if !resp.status().is_success() {
        return Err(anyhow!("weather API: HTTP {}", resp.status()));
    }

    let data: MetResponse = resp.json().await.map_err(|e| anyhow!("weather parse: {e}"))?;
    build_forecast(&data.properties.timeseries)
}

fn build_forecast(ts: &[Timeseries]) -> Result<WeatherForecast> {
    if ts.is_empty() {
        return Err(anyhow!("empty timeseries"));
    }

    let current_temp = ts[0].data.instant.details.air_temperature;
    let current_symbol = ts[0]
        .data
        .next_1_hours
        .as_ref()
        .map(|n| WeatherSymbol::from_code(&n.summary.symbol_code))
        .unwrap_or_default();

    // Next 6 hours
    let hours: Vec<HourlyPoint> = ts
        .iter()
        .take(7)
        .enumerate()
        .map(|(i, t)| HourlyPoint {
            hour_offset: i as i32,
            temp_c: t.data.instant.details.air_temperature,
            symbol: t
                .data
                .next_1_hours
                .as_ref()
                .map(|n| WeatherSymbol::from_code(&n.summary.symbol_code))
                .unwrap_or_default(),
            precip_mm: t
                .data
                .next_1_hours
                .as_ref()
                .map(|n| n.details.precipitation_amount)
                .unwrap_or(0.0),
        })
        .collect();

    let temps: Vec<f64> = hours.iter().map(|h| h.temp_c).collect();
    let high_c = temps.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    let low_c = temps.iter().cloned().fold(f64::INFINITY, f64::min);

    Ok(WeatherForecast {
        current_temp_c: current_temp,
        current_symbol,
        high_c,
        low_c,
        hours,
        city: None, // Reverse geocoding is optional
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn rejects_out_of_range_or_non_finite_coordinates() {
        let client = reqwest::Client::new();
        assert!(fetch_weather(&client, f64::NAN, 0.0).await.is_err());
        assert!(fetch_weather(&client, 95.0, 0.0).await.is_err());
        assert!(fetch_weather(&client, 10.0, -200.0).await.is_err());
    }
}
