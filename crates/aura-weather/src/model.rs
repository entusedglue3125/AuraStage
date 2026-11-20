//! Weather data models.

use serde::{Deserialize, Serialize};

/// Hourly weather point.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HourlyPoint {
    /// Hours from now (0 = current).
    pub hour_offset: i32,
    /// Temperature in Celsius.
    pub temp_c: f64,
    /// WMO weather symbol code (e.g. "clearsky_day").
    pub symbol: WeatherSymbol,
    /// Precipitation amount in mm (may be 0).
    pub precip_mm: f64,
}

/// Weather symbol code.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum WeatherSymbol {
    #[default]
    ClearskyDay,
    ClearskyNight,
    FairDay,
    FairNight,
    PartlycloudyDay,
    PartlycloudyNight,
    Cloudy,
    Fog,
    LightRain,
    Rain,
    HeavyRain,
    Sleet,
    Snow,
    HeavySnow,
    Thunder,
    Unknown(String),
}

impl WeatherSymbol {
    pub fn from_code(code: &str) -> Self {
        match code {
            "clearsky_day" => Self::ClearskyDay,
            "clearsky_night" => Self::ClearskyNight,
            "fair_day" => Self::FairDay,
            "fair_night" => Self::FairNight,
            "partlycloudy_day" => Self::PartlycloudyDay,
            "partlycloudy_night" => Self::PartlycloudyNight,
            "cloudy" => Self::Cloudy,
            "fog" => Self::Fog,
            "lightrain" | "lightrainshowers_day" | "lightrainshowers_night" => Self::LightRain,
            "rain" | "rainshowers_day" | "rainshowers_night" => Self::Rain,
            "heavyrain" | "heavyrainshowers_day" | "heavyrainshowers_night" => Self::HeavyRain,
            "lightsleet" | "sleet" | "sleetshowers_day" | "sleetshowers_night" => Self::Sleet,
            "lightsnow" | "snow" | "snowshowers_day" | "snowshowers_night" => Self::Snow,
            "heavysnow" | "heavysnowshowers_day" | "heavysnowshowers_night" => Self::HeavySnow,
            s if s.contains("thunder") => Self::Thunder,
            other => Self::Unknown(other.to_string()),
        }
    }
}

/// A full 6-hour forecast.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct WeatherForecast {
    pub current_temp_c: f64,
    pub current_symbol: WeatherSymbol,
    pub high_c: f64,
    pub low_c: f64,
    pub hours: Vec<HourlyPoint>,
    pub city: Option<String>,
}
