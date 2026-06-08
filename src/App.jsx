import React, { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { isSupabaseConfigured, supabase } from "./supabaseClient";

const defaultRestaurant = {
  name: import.meta.env.VITE_RESTAURANT_NAME || "Soul Crust",
  reviewUrl:
    import.meta.env.VITE_GOOGLE_REVIEW_URL ||
    "https://www.google.com/maps/place/Soul+Crust/@24.0761113,75.0699827,21z/data=!4m8!3m7!1s0x39642d000489aaf9:0x849d872b5e4d4dbb!8m2!3d24.0761114!4d75.0702804!9m1!1b1!16s%2Fg%2F11y485240z?entry=ttu&g_ep=EgoyMDI2MDYwMS4wIKXMDSoASAFQAw%3D%3D",
};

const reviewTemplates = {
  1: [
    "The visit did not meet my expectations. The team was polite, but the service and food quality need real improvement.",
    "I had a disappointing experience here. I hope the restaurant can improve the waiting time and consistency of the dishes.",
    "Unfortunately, my meal was not up to the mark. The staff tried to help, but the overall experience needs attention.",
    "The restaurant has potential, but my visit had issues with service speed and food freshness.",
    "I did not have the experience I expected. Better coordination and quality control would make a big difference.",
  ],
  2: [
    "The restaurant has a nice setup, but my experience was mixed. Some items were good, while service and timing could improve.",
    "There were a few positives, but the overall visit felt inconsistent. I hope the team can work on speed and food quality.",
    "The staff was courteous, but the food and service did not fully match expectations.",
    "A decent place with room to improve. The ambience was fine, but the meal could have been better prepared.",
    "My experience was okay, but not memorable. Better consistency would help this restaurant a lot.",
  ],
  3: [
    "A decent experience overall. The food was enjoyable, and with slightly quicker service it could be even better.",
    "Good place for a casual meal. The ambience was pleasant, though a few dishes could use more flavor.",
    "The restaurant was fine overall. The staff was helpful, and the food was satisfactory.",
    "A balanced experience with good service and average food. I would consider visiting again.",
    "Nice ambience and friendly staff. The meal was decent, with some room for improvement.",
  ],
  4: [
    "Very good experience overall. The food was tasty, the staff was friendly, and the ambience made the visit enjoyable.",
    "I had a great time here. The service was warm, the food was fresh, and most dishes were well prepared.",
    "A really nice restaurant with good food and a comfortable atmosphere. I would happily recommend it.",
    "Great service and flavorful food. A few small improvements could make it perfect, but it was a lovely visit.",
    "Enjoyed the meal and the overall vibe. The staff was attentive, and the restaurant felt welcoming.",
  ],
  5: [
    "Excellent experience from start to finish. The food was delicious, the service was quick, and the ambience was wonderful.",
    "Absolutely loved this place. The staff was welcoming, every dish tasted fresh, and the overall experience was fantastic.",
    "One of the best restaurant experiences I have had recently. Great food, great service, and a very pleasant atmosphere.",
    "Highly recommended. The food was full of flavor, the service was thoughtful, and everything felt well managed.",
    "Amazing visit. The restaurant delivered on taste, hospitality, and ambience. I would definitely come back again.",
  ],
};

function getQueryConfig() {
  const params = new URLSearchParams(window.location.search);
  return {
    id: params.get("restaurantId") || "",
    name: params.get("restaurant") || defaultRestaurant.name,
    reviewUrl: params.get("reviewUrl") || defaultRestaurant.reviewUrl,
  };
}

function getRestaurantSlugFromPath() {
  const match = window.location.pathname.match(/^\/r\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : "";
}

function createSlug(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70);
}

function createUniqueSlug(name) {
  const baseSlug = createSlug(name) || "restaurant";
  return `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
}

function createReviewPageUrl(restaurant) {
  if (restaurant.slug) {
    return new URL(`/r/${restaurant.slug}`, window.location.origin).toString();
  }

  const url = new URL(window.location.origin);
  url.searchParams.set("restaurantId", restaurant.id);
  url.searchParams.set("restaurant", restaurant.name);
  url.searchParams.set("reviewUrl", restaurant.google_review_url);
  return url.toString();
}

function createRestaurantDashboardUrl(restaurant) {
  const url = new URL("/dashboard", window.location.origin);
  url.searchParams.set("restaurantId", restaurant.id);
  return url.toString();
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy copy path.
    }
  }

  const textArea = document.createElement("textarea");
  textArea.value = text;
  textArea.setAttribute("readonly", "");
  textArea.style.position = "fixed";
  textArea.style.left = "-9999px";
  textArea.style.top = "0";
  document.body.appendChild(textArea);
  textArea.focus();
  textArea.select();

  try {
    return document.execCommand("copy");
  } finally {
    document.body.removeChild(textArea);
  }
}

async function trackReviewPageVisit(restaurantId) {
  if (!restaurantId || !isSupabaseConfigured) {
    return;
  }

  const { error } = await supabase.from("review_page_visits").insert({
    restaurant_id: restaurantId,
  });

  if (error) {
    console.warn("Could not track page visit:", error.message);
  }
}

async function trackReviewClick({ restaurantId, rating }) {
  if (!restaurantId || !isSupabaseConfigured) {
    return;
  }

  const { error } = await supabase.from("review_clicks").insert({
    restaurant_id: restaurantId,
    rating,
  });

  if (error) {
    console.warn("Could not track review click:", error.message);
  }
}

function getRandomSeed() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function shuffleReviews(reviews) {
  return [...reviews].sort(() => Math.random() - 0.5);
}

async function fetchAiReviews({ restaurantName, rating }) {
  const response = await fetch("/api/generate-reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      restaurantName,
      rating,
      randomSeed: getRandomSeed(),
      generatedAt: new Date().toISOString(),
    }),
  });

  if (!response.ok) {
    throw new Error("Could not generate reviews right now.");
  }

  const data = await response.json();
  return Array.isArray(data.reviews) && data.reviews.length
    ? data.reviews.slice(0, 5)
    : shuffleReviews(reviewTemplates[rating]);
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const isAdmin = window.location.pathname === "/admin" || params.get("admin") === "true";
  const isDashboard = window.location.pathname === "/dashboard";

  if (isDashboard) {
    return <RestaurantDashboard />;
  }

  if (isAdmin) {
    return <AdminDashboard />;
  }

  return <ReviewPage />;
}

function AdminDashboard() {
  const [session, setSession] = useState(null);
  const [authMode, setAuthMode] = useState("sign-in");
  const [authForm, setAuthForm] = useState({ email: "", password: "" });
  const [restaurants, setRestaurants] = useState([]);
  const [form, setForm] = useState({ name: "", googleReviewUrl: "" });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const [editingId, setEditingId] = useState("");
  const [editForm, setEditForm] = useState({ name: "", googleReviewUrl: "" });
  const [qrPreview, setQrPreview] = useState({ restaurantId: "", dataUrl: "" });

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session) {
      loadRestaurants();
    } else {
      setRestaurants([]);
    }
  }, [session]);

  async function loadRestaurants() {
    setLoading(true);
    setMessage("");

    const { data, error } = await supabase
      .from("restaurants")
      .select("id,name,slug,google_review_url,created_at")
      .order("created_at", { ascending: false });

    if (error) {
      setMessage(error.message);
    } else {
      setRestaurants(data || []);
    }

    setLoading(false);
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    setMessage("");

    const email = authForm.email.trim();
    const password = authForm.password;

    if (!email || !password) {
      setMessage("Enter email and password.");
      return;
    }

    const authRequest =
      authMode === "sign-up"
        ? supabase.auth.signUp({ email, password })
        : supabase.auth.signInWithPassword({ email, password });

    const { error } = await authRequest;

    if (error) {
      setMessage(error.message);
      return;
    }

    setMessage(authMode === "sign-up" ? "Account created. Check your email if confirmation is enabled." : "Signed in.");
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setMessage("Signed out.");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const name = form.name.trim();
    const googleReviewUrl = form.googleReviewUrl.trim();

    if (!name || !googleReviewUrl) {
      setMessage("Enter both restaurant name and Google review link.");
      return;
    }

    try {
      new URL(googleReviewUrl);
    } catch {
      setMessage("Enter a valid Google review URL.");
      return;
    }

    const { error } = await supabase.from("restaurants").insert({
      name,
      slug: createUniqueSlug(name),
      google_review_url: googleReviewUrl,
      owner_id: session.user.id,
    });

    if (error) {
      setMessage(error.message);
      return;
    }

    setForm({ name: "", googleReviewUrl: "" });
    setMessage(`${name} added.`);
    loadRestaurants();
  }

  async function copyReviewPageUrl(restaurant) {
    const copied = await copyTextToClipboard(createReviewPageUrl(restaurant));
    setMessage(
      copied
        ? `Review page link copied for ${restaurant.name}.`
        : "Could not copy automatically. Open the link and copy it from the address bar.",
    );
  }

  async function showQrCode(restaurant) {
    if (qrPreview.restaurantId === restaurant.id) {
      setQrPreview({ restaurantId: "", dataUrl: "" });
      return;
    }

    const dataUrl = await QRCode.toDataURL(createReviewPageUrl(restaurant), {
      errorCorrectionLevel: "H",
      margin: 2,
      width: 360,
      color: {
        dark: "#17202a",
        light: "#ffffff",
      },
    });

    setQrPreview({ restaurantId: restaurant.id, dataUrl });
    setConfirmDeleteId("");
    setEditingId("");
    setMessage(`QR code ready for ${restaurant.name}.`);
  }

  function downloadQrCode(restaurant) {
    if (!qrPreview.dataUrl) {
      return;
    }

    const link = document.createElement("a");
    const fileName = restaurant.name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    link.href = qrPreview.dataUrl;
    link.download = `${fileName || "restaurant"}-review-qr.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  async function deleteRestaurant(restaurantId) {
    const { error } = await supabase.from("restaurants").delete().eq("id", restaurantId);

    if (error) {
      setMessage(error.message);
      return;
    }

    setRestaurants(restaurants.filter((restaurant) => restaurant.id !== restaurantId));
    setConfirmDeleteId("");
    setMessage("Restaurant deleted.");
  }

  function startEditRestaurant(restaurant) {
    setConfirmDeleteId("");
    setEditingId(restaurant.id);
    setEditForm({
      name: restaurant.name,
      googleReviewUrl: restaurant.google_review_url,
    });
    setMessage("");
  }

  async function saveRestaurantEdit(restaurantId) {
    const name = editForm.name.trim();
    const googleReviewUrl = editForm.googleReviewUrl.trim();

    if (!name || !googleReviewUrl) {
      setMessage("Enter both restaurant name and Google review link.");
      return;
    }

    try {
      new URL(googleReviewUrl);
    } catch {
      setMessage("Enter a valid Google review URL.");
      return;
    }

    const { error } = await supabase
      .from("restaurants")
      .update({
        name,
        google_review_url: googleReviewUrl,
      })
      .eq("id", restaurantId);

    if (error) {
      setMessage(error.message);
      return;
    }

    setRestaurants(
      restaurants.map((restaurant) =>
        restaurant.id === restaurantId
          ? { ...restaurant, name, google_review_url: googleReviewUrl }
          : restaurant,
      ),
    );
    setEditingId("");
    setEditForm({ name: "", googleReviewUrl: "" });
    setMessage(`${name} updated.`);
  }

  if (!isSupabaseConfigured) {
    return (
      <main className="app-shell admin-shell">
        <section className="admin-panel" aria-labelledby="admin-title">
          <p className="eyebrow">Setup needed</p>
          <h1 id="admin-title">Connect Supabase</h1>
          <p className="empty-state">
            Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to your `.env` file, then restart the dev server.
          </p>
        </section>
      </main>
    );
  }

  if (loading && !session) {
    return (
      <main className="app-shell admin-shell">
        <section className="admin-panel">
          <div className="loading-state">
            <span className="spinner" aria-hidden="true" />
            Loading dashboard...
          </div>
        </section>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="app-shell admin-shell">
        <section className="auth-panel" aria-labelledby="auth-title">
          <p className="eyebrow">Restaurant owner</p>
          <h1 id="auth-title">{authMode === "sign-up" ? "Create account" : "Sign in"}</h1>

          <form className="admin-form auth-form" onSubmit={handleAuthSubmit}>
            <label>
              Email
              <input
                autoComplete="email"
                onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })}
                placeholder="owner@example.com"
                type="email"
                value={authForm.email}
              />
            </label>

            <label>
              Password
              <input
                autoComplete={authMode === "sign-up" ? "new-password" : "current-password"}
                minLength="6"
                onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })}
                placeholder="Minimum 6 characters"
                type="password"
                value={authForm.password}
              />
            </label>

            <button className="primary-button" type="submit">
              {authMode === "sign-up" ? "Create account" : "Sign in"}
            </button>
          </form>

          <button
            className="link-button"
            onClick={() => {
              setAuthMode(authMode === "sign-up" ? "sign-in" : "sign-up");
              setMessage("");
            }}
            type="button"
          >
            {authMode === "sign-up" ? "Already have an account? Sign in" : "New owner? Create account"}
          </button>

          {message && <p className="admin-message">{message}</p>}
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell admin-shell">
      <section className="admin-panel" aria-labelledby="admin-title">
        <div className="admin-header">
          <div>
            <p className="eyebrow">Admin dashboard</p>
            <h1 id="admin-title">Restaurants</h1>
          </div>
          <div className="admin-nav">
            <a className="text-link" href="/">
              Review page
            </a>
            <button className="link-button" onClick={handleSignOut} type="button">
              Sign out
            </button>
          </div>
        </div>

        <form className="admin-form" onSubmit={handleSubmit}>
          <label>
            Restaurant name
            <input
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="Soul Crust"
              type="text"
              value={form.name}
            />
          </label>

          <label>
            Google review link
            <input
              onChange={(event) => setForm({ ...form, googleReviewUrl: event.target.value })}
              placeholder="https://www.google.com/maps/place/..."
              type="url"
              value={form.googleReviewUrl}
            />
          </label>

          <button className="primary-button" type="submit">
            Add restaurant
          </button>
        </form>

        {message && <p className="admin-message">{message}</p>}

        <div className="restaurant-table" aria-label="Restaurant list">
          <div className="table-head">
            <span>Restaurant</span>
            <span>Actions</span>
          </div>

          {restaurants.length === 0 && (
            <p className="empty-state">{loading ? "Loading restaurants..." : "No restaurants added yet."}</p>
          )}

          {restaurants.map((restaurant) => (
            <article className="restaurant-row" key={restaurant.id}>
              {editingId === restaurant.id ? (
                <div className="edit-fields">
                  <label>
                    Restaurant name
                    <input
                      onChange={(event) => setEditForm({ ...editForm, name: event.target.value })}
                      type="text"
                      value={editForm.name}
                    />
                  </label>
                  <label>
                    Google review link
                    <input
                      onChange={(event) => setEditForm({ ...editForm, googleReviewUrl: event.target.value })}
                      type="url"
                      value={editForm.googleReviewUrl}
                    />
                  </label>
                </div>
              ) : (
                <div>
                  <h2>{restaurant.name}</h2>
                  <p>{createReviewPageUrl(restaurant)}</p>
                </div>
              )}
              <div className="row-actions">
                {editingId === restaurant.id ? (
                  <>
                    <button
                      className="primary-button"
                      onClick={() => saveRestaurantEdit(restaurant.id)}
                      type="button"
                    >
                      Save
                    </button>
                    <button
                      className="secondary-button"
                      onClick={() => {
                        setEditingId("");
                        setEditForm({ name: "", googleReviewUrl: "" });
                        setMessage("");
                      }}
                      type="button"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <a
                      className="secondary-button"
                      href={createReviewPageUrl(restaurant)}
                      rel="noreferrer"
                      target="_blank"
                    >
                      Open
                    </a>
                    <button
                      className="secondary-button"
                      onClick={() => copyReviewPageUrl(restaurant)}
                      type="button"
                    >
                      Copy link
                    </button>
                    <button
                      className="secondary-button"
                      onClick={() => startEditRestaurant(restaurant)}
                      type="button"
                    >
                      Edit
                    </button>
                    <button
                      className="secondary-button"
                      onClick={() => showQrCode(restaurant)}
                      type="button"
                    >
                      QR
                    </button>
                    <a
                      className="secondary-button"
                      href={createRestaurantDashboardUrl(restaurant)}
                    >
                      Dashboard
                    </a>
                    <button
                      className="danger-button"
                      onClick={() => {
                        if (confirmDeleteId === restaurant.id) {
                          deleteRestaurant(restaurant.id);
                        } else {
                          setConfirmDeleteId(restaurant.id);
                          setEditingId("");
                          setMessage(`Click confirm delete to remove ${restaurant.name}.`);
                        }
                      }}
                      type="button"
                    >
                      {confirmDeleteId === restaurant.id ? "Confirm delete" : "Delete"}
                    </button>
                  </>
                )}
                {confirmDeleteId === restaurant.id && editingId !== restaurant.id && (
                  <button
                    className="secondary-button"
                    onClick={() => {
                      setConfirmDeleteId("");
                      setMessage("");
                    }}
                    type="button"
                  >
                    Cancel
                  </button>
                )}
              </div>
              {qrPreview.restaurantId === restaurant.id && (
                <div className="qr-panel">
                  <div className="qr-image-wrap">
                    <img alt={`${restaurant.name} review QR code`} src={qrPreview.dataUrl} />
                  </div>
                  <div className="qr-copy">
                    <h3>{restaurant.name} review QR</h3>
                    <p>Use this QR code on table tents, receipts, posters, and takeaway packaging.</p>
                    <button
                      className="primary-button"
                      onClick={() => downloadQrCode(restaurant)}
                      type="button"
                    >
                      Download PNG
                    </button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function getTodayInputValue() {
  return new Date().toISOString().slice(0, 10);
}

function getDateInputDaysAgo(days) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

function getLocalDateKey(dateValue) {
  return new Date(dateValue).toLocaleDateString("en-CA");
}

function buildDailyRows({ visits, clicks, dateFrom, dateTo }) {
  const rows = {};
  const start = new Date(`${dateFrom}T00:00:00`);
  const end = new Date(`${dateTo}T00:00:00`);

  for (let date = new Date(start); date <= end; date.setDate(date.getDate() + 1)) {
    const key = date.toLocaleDateString("en-CA");
    rows[key] = { date: key, visits: 0, clicks: 0 };
  }

  visits.forEach((visit) => {
    const key = getLocalDateKey(visit.created_at);
    if (rows[key]) {
      rows[key].visits += 1;
    }
  });

  clicks.forEach((click) => {
    const key = getLocalDateKey(click.created_at);
    if (rows[key]) {
      rows[key].clicks += 1;
    }
  });

  return Object.values(rows).reverse();
}

function RestaurantDashboard() {
  const params = new URLSearchParams(window.location.search);
  const restaurantId = params.get("restaurantId");
  const [session, setSession] = useState(null);
  const [restaurant, setRestaurant] = useState(null);
  const [visits, setVisits] = useState([]);
  const [clicks, setClicks] = useState([]);
  const [dateFrom, setDateFrom] = useState(getDateInputDaysAgo(30));
  const [dateTo, setDateTo] = useState(getTodayInputValue());
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session && restaurantId) {
      loadDashboardData();
    }
  }, [session, restaurantId]);

  async function loadDashboardData() {
    setLoading(true);
    setMessage("");

    const { data: restaurantData, error: restaurantError } = await supabase
      .from("restaurants")
      .select("id,name,slug,google_review_url,created_at")
      .eq("id", restaurantId)
      .single();

    if (restaurantError) {
      setMessage(restaurantError.message);
      setLoading(false);
      return;
    }

    const [{ data: visitData, error: visitError }, { data: clickData, error: clickError }] =
      await Promise.all([
        supabase
          .from("review_page_visits")
          .select("id,restaurant_id,created_at")
          .eq("restaurant_id", restaurantId)
          .order("created_at", { ascending: false }),
        supabase
          .from("review_clicks")
          .select("id,restaurant_id,rating,created_at")
          .eq("restaurant_id", restaurantId)
          .order("created_at", { ascending: false }),
      ]);

    if (visitError || clickError) {
      setMessage(visitError?.message || clickError?.message);
    }

    setRestaurant(restaurantData);
    setVisits(visitData || []);
    setClicks(clickData || []);
    setLoading(false);
  }

  if (loading && !session) {
    return (
      <main className="app-shell admin-shell">
        <section className="admin-panel">
          <div className="loading-state">
            <span className="spinner" aria-hidden="true" />
            Loading dashboard...
          </div>
        </section>
      </main>
    );
  }

  if (!restaurantId) {
    return (
      <main className="app-shell admin-shell">
        <section className="auth-panel">
          <p className="eyebrow">Analytics</p>
          <h1>Missing restaurant</h1>
          <p className="empty-state">Open this page from a restaurant dashboard button.</p>
          <a className="primary-button" href="/admin">
            Go to admin
          </a>
        </section>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="app-shell admin-shell">
        <section className="auth-panel">
          <p className="eyebrow">Analytics</p>
          <h1>Sign in required</h1>
          <p className="empty-state">Open the admin dashboard and sign in to view restaurant analytics.</p>
          <a className="primary-button" href="/admin">
            Go to admin
          </a>
        </section>
      </main>
    );
  }

  const dailyRows = buildDailyRows({ visits, clicks, dateFrom, dateTo });
  const filteredVisits = dailyRows.reduce((total, row) => total + row.visits, 0);
  const filteredClicks = dailyRows.reduce((total, row) => total + row.clicks, 0);
  const conversionRate = filteredVisits > 0 ? Math.round((filteredClicks / filteredVisits) * 100) : 0;

  return (
    <main className="app-shell admin-shell">
      <section className="admin-panel analytics-panel" aria-labelledby="analytics-title">
        <div className="admin-header print-hide">
          <div>
            <p className="eyebrow">Restaurant analytics</p>
            <h1 id="analytics-title">{restaurant?.name || "Dashboard"}</h1>
          </div>
          <div className="admin-nav">
            <a className="text-link" href="/admin">
              Back to admin
            </a>
            <button className="secondary-button" onClick={() => window.print()} type="button">
              Export PDF
            </button>
          </div>
        </div>

        {message && <p className="admin-message">{message}</p>}

        {loading ? (
          <div className="loading-state">
            <span className="spinner" aria-hidden="true" />
            Loading analytics...
          </div>
        ) : (
          <>
            <div className="print-title">
              <p className="eyebrow">Restaurant analytics report</p>
              <h1>{restaurant?.name}</h1>
            </div>

            <div className="date-filter print-hide">
              <label>
                From
                <input
                  max={dateTo}
                  onChange={(event) => setDateFrom(event.target.value)}
                  type="date"
                  value={dateFrom}
                />
              </label>
              <label>
                To
                <input
                  min={dateFrom}
                  onChange={(event) => setDateTo(event.target.value)}
                  type="date"
                  value={dateTo}
                />
              </label>
            </div>

            <div className="metric-grid">
              <article>
                <span>Links opened</span>
                <strong>{filteredVisits}</strong>
              </article>
              <article>
                <span>Review clicks</span>
                <strong>{filteredClicks}</strong>
              </article>
              <article>
                <span>Click rate</span>
                <strong>{conversionRate}%</strong>
              </article>
            </div>

            <div className="analytics-table">
              <div className="analytics-head">
                <span>Date</span>
                <span>Links opened</span>
                <span>Review clicks</span>
              </div>
              {dailyRows.map((row) => (
                <div className="analytics-row" key={row.date}>
                  <span>{row.date}</span>
                  <span>{row.visits}</span>
                  <span>{row.clicks}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </main>
  );
}

function ReviewPage() {
  const initialRestaurant = useMemo(getQueryConfig, []);
  const restaurantSlug = useMemo(getRestaurantSlugFromPath, []);
  const [restaurant, setRestaurant] = useState(initialRestaurant);
  const [restaurantLoading, setRestaurantLoading] = useState(Boolean(restaurantSlug));
  const [restaurantError, setRestaurantError] = useState("");
  const visitTrackedRef = useRef(false);
  const [rating, setRating] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedReview, setCopiedReview] = useState("");

  useEffect(() => {
    async function loadRestaurantFromSlug() {
      if (!restaurantSlug) {
        return;
      }

      if (!isSupabaseConfigured) {
        setRestaurantError("Restaurant short links need Supabase configuration.");
        setRestaurantLoading(false);
        return;
      }

      const { data, error: slugError } = await supabase
        .from("restaurants")
        .select("id,name,slug,google_review_url")
        .eq("slug", restaurantSlug)
        .single();

      if (slugError || !data) {
        setRestaurantError("This restaurant link was not found.");
      } else {
        setRestaurant({
          id: data.id,
          name: data.name,
          slug: data.slug,
          reviewUrl: data.google_review_url,
        });
      }

      setRestaurantLoading(false);
    }

    loadRestaurantFromSlug();
  }, [restaurantSlug]);

  useEffect(() => {
    if (restaurantLoading || visitTrackedRef.current) {
      return;
    }

    visitTrackedRef.current = true;
    trackReviewPageVisit(restaurant.id);
  }, [restaurant.id, restaurantLoading]);

  async function handleRatingSelect(nextRating) {
    setRating(nextRating);
    setLoading(true);
    setError("");
    setCopiedReview("");

    try {
      const generatedReviews = await fetchAiReviews({
        restaurantName: restaurant.name,
        rating: nextRating,
      });
      setReviews(generatedReviews);
    } catch (err) {
      setError(err.message);
      setReviews(shuffleReviews(reviewTemplates[nextRating]));
    } finally {
      setLoading(false);
    }
  }

  async function handleReviewClick(review) {
    try {
      await copyTextToClipboard(review);
      setCopiedReview(review);
    } catch (error) {
      console.warn("Could not copy review to clipboard:", error.message);
      setCopiedReview(review);
    }

    trackReviewClick({ restaurantId: restaurant.id, rating });

    setTimeout(() => {
      window.location.assign(restaurant.reviewUrl);
    }, 450);
  }

  return (
    <main className="app-shell">
      <section className="review-panel" aria-labelledby="page-title">
        <div className="brand-row">
          <div className="brand-mark" aria-hidden="true">
            AI
          </div>
          <span>Review Assistant</span>
        </div>

        {restaurantLoading ? (
          <div className="loading-state">
            <span className="spinner" aria-hidden="true" />
            Loading restaurant...
          </div>
        ) : restaurantError ? (
          <p className="error-state">{restaurantError}</p>
        ) : (
          <>
            <div className="restaurant-header">
              <p className="eyebrow">How was your visit?</p>
              <h1 id="page-title">{restaurant.name}</h1>
              <p className="review-subtitle">Choose a rating and pick a review that matches your real experience.</p>
            </div>

            <div className="rating-area" aria-label="Choose a rating">
              {[1, 2, 3, 4, 5].map((starCount) => (
                <button
                  className={`rating-button ${rating === starCount ? "active" : ""}`}
                  key={starCount}
                  onClick={() => handleRatingSelect(starCount)}
                  type="button"
                >
                  <span className="stars" aria-hidden="true">
                    {Array.from({ length: starCount }).map((_, index) => (
                      <span key={index}>*</span>
                    ))}
                  </span>
                  <span>{starCount} star{starCount > 1 ? "s" : ""}</span>
                </button>
              ))}
            </div>

            <section className="suggestions" aria-live="polite">
              <div className="section-title">
                <span className="section-icon" aria-hidden="true">"</span>
                <h2>{rating ? `${rating}-star review ideas` : "Review ideas"}</h2>
              </div>

              {!rating && (
                <p className="empty-state">Select a rating to generate five ready-to-use review options.</p>
              )}

              {loading && (
                <div className="loading-state">
                  <span className="spinner" aria-hidden="true" />
                  Creating review options...
                </div>
              )}

              {error && <p className="error-state">{error} Showing fallback suggestions.</p>}

              {!loading && reviews.length > 0 && (
                <div className="review-list">
                  {reviews.map((review) => (
                    <button
                      className="review-option"
                      key={review}
                      onClick={() => handleReviewClick(review)}
                      type="button"
                    >
                      <span>{review}</span>
                      <span className="review-action">
                        {copiedReview === review ? "Copied, opening..." : "Click, copy & open"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
            <p className="honest-note">Please post only if the selected review honestly reflects your visit.</p>
          </>
        )}
      </section>
    </main>
  );
}
