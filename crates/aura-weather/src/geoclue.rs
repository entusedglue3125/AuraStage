//! GeoClue2 D-Bus client for getting device location on Linux,
//! with graceful no-op fallback on macOS and Windows (handled by IP geolocation).

use anyhow::Result;

/// GPS/WiFi location coordinates.
#[derive(Debug, Clone, Copy)]
pub struct Location {
    pub latitude: f64,
    pub longitude: f64,
    pub accuracy: f64,
}

#[cfg(target_os = "linux")]
pub async fn get_location() -> Result<Option<Location>> {
    use anyhow::anyhow;
    use zbus::Connection;

    let conn = Connection::system().await?;

    // Create a GeoClue2 Manager client via raw D-Bus call
    let manager = zbus::Proxy::new(
        &conn,
        "org.freedesktop.GeoClue2",
        "/org/freedesktop/GeoClue2/Manager",
        "org.freedesktop.GeoClue2.Manager",
    )
    .await?;

    // Create client
    let client_path: zbus::zvariant::OwnedObjectPath = manager
        .call("GetClient", &())
        .await
        .map_err(|e| anyhow!("GeoClue2 GetClient: {e}"))?;

    let client = zbus::Proxy::new(
        &conn,
        "org.freedesktop.GeoClue2",
        client_path.as_str(),
        "org.freedesktop.GeoClue2.Client",
    )
    .await?;

    // Set DesktopId
    client
        .set_property("DesktopId", "aurastage")
        .await
        .ok();

    // Start the client
    let _: zbus::Result<()> = client.call("Start", &()).await;

    // Read location
    let loc_path: zbus::zvariant::OwnedObjectPath = client
        .get_property("Location")
        .await
        .map_err(|e| anyhow!("GeoClue2 Location property: {e}"))?;

    if loc_path.as_str() == "/" {
        return Ok(None); // Not yet acquired
    }

    let loc = zbus::Proxy::new(
        &conn,
        "org.freedesktop.GeoClue2",
        loc_path.as_str(),
        "org.freedesktop.GeoClue2.Location",
    )
    .await?;

    let latitude: f64 = loc.get_property("Latitude").await?;
    let longitude: f64 = loc.get_property("Longitude").await?;
    let accuracy: f64 = loc.get_property("Accuracy").await?;

    Ok(Some(Location { latitude, longitude, accuracy }))
}

#[cfg(target_os = "macos")]
pub async fn get_location() -> Result<Option<Location>> {
    Ok(None)
}

#[cfg(target_os = "windows")]
pub async fn get_location() -> Result<Option<Location>> {
    Ok(None)
}
