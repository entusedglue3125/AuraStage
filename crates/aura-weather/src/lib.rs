//! aura-weather: location via GeoClue2 D-Bus (Linux) or IP geolocation fallback
//! (macOS/Windows), and weather forecasts via api.met.no.

pub mod geoclue;
pub mod met;
pub mod model;

pub use model::{WeatherForecast, HourlyPoint, WeatherSymbol};
