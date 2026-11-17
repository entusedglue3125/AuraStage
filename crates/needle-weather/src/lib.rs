//! needle-weather: location via GeoClue2 D-Bus and weather via api.met.no.

pub mod geoclue;
pub mod met;
pub mod model;

pub use model::{WeatherForecast, HourlyPoint, WeatherSymbol};
