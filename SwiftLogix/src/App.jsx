import { CircleDot, Clock3, Route, Truck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { io } from "socket.io-client";
import "./App.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || "http://localhost:4000";
const FILTER_STATUSES = ["All", "Picked Up", "Out for Delivery", "Delivered"];
const STATUS_COLORS = {
  "Picked Up": "#f59e0b",
  "Out for Delivery": "#0ea5e9",
  Delivered: "#16a34a",
};

function getNextStatus(currentStatus) {
  if (currentStatus === "Picked Up") return "Out for Delivery";
  if (currentStatus === "Out for Delivery") return "Delivered";
  return "Picked Up";
}

function MapFocusController({ driver }) {
  const map = useMap();

  useEffect(() => {
    if (!driver) return;
    map.flyTo([driver.lat, driver.lng], 14, { duration: 0.75 });
  }, [driver, map]);

  return null;
}

function App() {
  const [drivers, setDrivers] = useState([]);
  const [feed, setFeed] = useState([]);
  const [connected, setConnected] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [query, setQuery] = useState("");
  const [focusedDriverId, setFocusedDriverId] = useState(null);
  const [newDriver, setNewDriver] = useState({
    name: "",
    orderId: "",
    status: "Picked Up",
    lat: "",
    lng: "",
  });
  const socketRef = useRef(null);

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      transports: ["websocket"],
    });

    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
    });

    socket.on("disconnect", () => {
      setConnected(false);
    });

    socket.on("drivers:init", (initialDrivers) => {
      setDrivers(initialDrivers);
    });

    socket.on("driver:created", (driver) => {
      setDrivers((prev) => [...prev, driver]);
      setFeed((prev) =>
        [
          {
            id: `created-${driver.id}-${Date.now()}`,
            message: `${driver.name} added to fleet`,
            time: new Date().toLocaleTimeString(),
            status: driver.status,
          },
          ...prev,
        ].slice(0, 10),
      );
    });

    socket.on("driver:updated", (updatedDriver) => {
      setDrivers((prev) =>
        prev.map((driver) =>
          driver.id === updatedDriver.id
            ? { ...driver, ...updatedDriver }
            : driver,
        ),
      );
      setFeed((prev) =>
        [
          {
            id: `updated-${updatedDriver.id}-${Date.now()}`,
            message: `${updatedDriver.name} status set to ${updatedDriver.status}`,
            time: new Date().toLocaleTimeString(),
            status: updatedDriver.status,
          },
          ...prev,
        ].slice(0, 10),
      );
    });

    socket.on("drivers:update", (updates) => {
      setDrivers((prev) => {
        const nextById = new Map(prev.map((driver) => [driver.id, driver]));

        updates.forEach((update) => {
          const existing = nextById.get(update.id) || {
            id: update.id,
            name: update.id.toUpperCase(),
          };
          nextById.set(update.id, { ...existing, ...update });
        });

        return Array.from(nextById.values());
      });

      setFeed((prev) => {
        const nextItems = updates.map((item) => ({
          id: `${item.id}-${item.timestamp}`,
          message: `${item.id.toUpperCase()} updated: ${item.status}`,
          time: new Date(item.timestamp).toLocaleTimeString(),
          status: item.status,
        }));

        return [...nextItems, ...prev].slice(0, 10);
      });
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!drivers.length) {
      setFocusedDriverId(null);
      return;
    }

    if (
      !focusedDriverId ||
      !drivers.some((driver) => driver.id === focusedDriverId)
    ) {
      setFocusedDriverId(drivers[0].id);
    }
  }, [drivers, focusedDriverId]);

  const totalDrivers = drivers.length;
  const activeDeliveries = drivers.filter(
    (d) => d.status !== "Delivered",
  ).length;
  const avgSpeed = useMemo(() => {
    if (!drivers.length) return 0;
    const total = drivers.reduce((sum, d) => sum + (d.speed || 0), 0);
    return Math.round(total / drivers.length);
  }, [drivers]);

  const filteredDrivers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return drivers.filter((driver) => {
      const matchesStatus =
        statusFilter === "All" || driver.status === statusFilter;
      const matchesQuery =
        !normalizedQuery ||
        driver.name?.toLowerCase().includes(normalizedQuery) ||
        driver.id?.toLowerCase().includes(normalizedQuery) ||
        driver.orderId?.toLowerCase().includes(normalizedQuery);

      return matchesStatus && matchesQuery;
    });
  }, [drivers, statusFilter, query]);

  const focusedDriver = useMemo(
    () =>
      filteredDrivers.find((driver) => driver.id === focusedDriverId) || null,
    [filteredDrivers, focusedDriverId],
  );

  const mapCenter = useMemo(() => {
    if (!filteredDrivers.length) return [3.139, 101.6869];
    const avgLat =
      filteredDrivers.reduce((sum, d) => sum + d.lat, 0) /
      filteredDrivers.length;
    const avgLng =
      filteredDrivers.reduce((sum, d) => sum + d.lng, 0) /
      filteredDrivers.length;
    return [avgLat, avgLng];
  }, [filteredDrivers]);

  function handleAdvanceStatus(driverId) {
    const target = drivers.find((driver) => driver.id === driverId);
    if (!target) return;

    const nextStatus = getNextStatus(target.status);

    fetch(`${API_URL}/api/drivers/${driverId}/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: nextStatus }),
    }).catch(() => {
      setFormError("Could not update driver status right now.");
    });
  }

  async function handleCreateDriver(event) {
    event.preventDefault();
    setFormError("");
    setSubmitting(true);

    try {
      const response = await fetch(`${API_URL}/api/drivers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(newDriver),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Failed to add driver");
      }

      setFocusedDriverId(result.id);
      setNewDriver({
        name: "",
        orderId: "",
        status: "Picked Up",
        lat: "",
        lng: "",
      });
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="dashboard">
      <header className="topbar">
        <div>
          <p className="eyebrow">SwiftLogix Control Tower</p>
          <h1>Live-Track Delivery & Operations Hub</h1>
        </div>
        <div className={`connection ${connected ? "online" : "offline"}`}>
          <CircleDot size={16} />
          {connected ? "Live Socket Connected" : "Reconnecting Socket..."}
        </div>
      </header>

      <section className="stats-grid">
        <article className="stat-card">
          <Truck size={20} />
          <div>
            <p>Total Drivers</p>
            <strong>{totalDrivers}</strong>
          </div>
        </article>
        <article className="stat-card">
          <Route size={20} />
          <div>
            <p>Active Deliveries</p>
            <strong>{activeDeliveries}</strong>
          </div>
        </article>
        <article className="stat-card">
          <Clock3 size={20} />
          <div>
            <p>Average Speed</p>
            <strong>{avgSpeed} km/h</strong>
          </div>
        </article>
      </section>

      <section className="controls-bar">
        <div className="chip-group">
          {FILTER_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              className={`chip ${statusFilter === status ? "active" : ""}`}
              onClick={() => setStatusFilter(status)}
            >
              {status}
            </button>
          ))}
        </div>
        <input
          type="search"
          className="search-box"
          placeholder="Search driver, ID, or order..."
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </section>

      <section className="panel-card add-driver-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow eyebrow-sub">Fleet admin</p>
            <h2>Add Driver</h2>
          </div>
          <p className="card-note">
            Create a live driver record and persist it in the local driver
            store.
          </p>
        </div>
        <form className="add-driver-form" onSubmit={handleCreateDriver}>
          <label className="field">
            <span>Driver name</span>
            <input
              type="text"
              placeholder="Eg. Faris"
              value={newDriver.name}
              onChange={(event) =>
                setNewDriver((prev) => ({ ...prev, name: event.target.value }))
              }
              required
            />
          </label>
          <label className="field">
            <span>Order ID</span>
            <input
              type="text"
              placeholder="Eg. ORD-2004"
              value={newDriver.orderId}
              onChange={(event) =>
                setNewDriver((prev) => ({
                  ...prev,
                  orderId: event.target.value,
                }))
              }
              required
            />
          </label>
          <label className="field">
            <span>Status</span>
            <select
              value={newDriver.status}
              onChange={(event) =>
                setNewDriver((prev) => ({
                  ...prev,
                  status: event.target.value,
                }))
              }
            >
              {FILTER_STATUSES.filter((status) => status !== "All").map(
                (status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ),
              )}
            </select>
          </label>
          <label className="field">
            <span>Latitude</span>
            <input
              type="number"
              step="0.0001"
              placeholder="Optional"
              value={newDriver.lat}
              onChange={(event) =>
                setNewDriver((prev) => ({ ...prev, lat: event.target.value }))
              }
            />
          </label>
          <label className="field">
            <span>Longitude</span>
            <input
              type="number"
              step="0.0001"
              placeholder="Optional"
              value={newDriver.lng}
              onChange={(event) =>
                setNewDriver((prev) => ({ ...prev, lng: event.target.value }))
              }
            />
          </label>
          <button
            type="submit"
            className="submit-driver-btn"
            disabled={submitting}
          >
            {submitting ? "Adding..." : "Add Driver"}
          </button>
        </form>
        {formError ? <p className="form-error">{formError}</p> : null}
      </section>

      <main className="content-grid">
        <div className="map-card">
          <h2>Driver Map ({filteredDrivers.length})</h2>
          <MapContainer
            center={mapCenter}
            zoom={12}
            scrollWheelZoom
            className="map-view"
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            <MapFocusController driver={focusedDriver} />

            {filteredDrivers.map((driver) => (
              <Marker key={driver.id} position={[driver.lat, driver.lng]}>
                <Popup>
                  <strong>{driver.name}</strong>
                  <br />
                  Order: {driver.orderId}
                  <br />
                  Status: {driver.status}
                  <br />
                  Speed: {driver.speed} km/h
                </Popup>
              </Marker>
            ))}
          </MapContainer>
        </div>

        <aside className="side-panel">
          <section className="panel-card">
            <h2>Live Order Feed</h2>
            <ul className="feed-list">
              {feed.length === 0 ? (
                <li className="feed-item muted">
                  Waiting for incoming updates...
                </li>
              ) : (
                feed.map((item) => (
                  <li key={item.id} className="feed-item">
                    <span
                      className="status-dot"
                      style={{
                        backgroundColor:
                          STATUS_COLORS[item.status] || "#64748b",
                      }}
                    />
                    <div>
                      <p>{item.message}</p>
                      <time>{item.time}</time>
                    </div>
                  </li>
                ))
              )}
            </ul>
          </section>

          <section className="panel-card">
            <h2>Fleet Snapshot</h2>
            <ul className="fleet-list">
              {filteredDrivers.length === 0 ? (
                <li className="fleet-empty">No drivers match your filter.</li>
              ) : (
                filteredDrivers.map((driver) => (
                  <li
                    key={driver.id}
                    className={`fleet-item ${focusedDriverId === driver.id ? "active" : ""}`}
                  >
                    <button
                      type="button"
                      className="fleet-focus"
                      onClick={() => setFocusedDriverId(driver.id)}
                    >
                      <div>
                        <p>{driver.name}</p>
                        <small>{driver.orderId}</small>
                      </div>
                    </button>
                    <div>
                      <span>{driver.status}</span>
                      <button
                        type="button"
                        className="fleet-action"
                        onClick={() => handleAdvanceStatus(driver.id)}
                      >
                        Advance
                      </button>
                    </div>
                  </li>
                ))
              )}
            </ul>
          </section>
        </aside>
      </main>
    </div>
  );
}

export default App;
