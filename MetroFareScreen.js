// Example mobile screen (React Native / Expo) that uses the Chennai Metro API.
//
// Try it:   npx create-expo-app metro-demo   then replace App.js with:
//             import MetroFareScreen from './MetroFareScreen'
//             export default function App() { return <MetroFareScreen /> }
//           and copy this file next to App.js.   npx expo start
//
// NOTE: written for you to copy into your own app - it has NOT been run on a phone here.

import React, { useState } from 'react'
import { View, Text, TextInput, Button, ActivityIndicator, StyleSheet, SafeAreaView, TouchableOpacity, Platform } from 'react-native'

// 1) WHERE IS THE API?
//    - Android emulator: the computer is "10.0.2.2" (localhost would be the phone itself!)
//    - iOS simulator:    "localhost" works
//    - Real phone:       use your deployed https:// URL (or your PC's Wi-Fi IP while testing)
const API_BASE_URL = __DEV__
  ? Platform.select({ android: 'http://10.0.2.2:3000', default: 'http://localhost:3000' })
  : 'https://YOUR-APP-NAME.onrender.com' // <- put your real public URL here

async function fetchJourney(from, to) {
  const params = new URLSearchParams({ from: from.trim(), to: to.trim() })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 70000) // free hosting may need ~1 min to wake up
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/journey?${params}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal
    })
    const json = await res.json()
    if (!json.ok) throw Object.assign(new Error(json.error.message), { code: json.error.code, details: json.error.details })
    return json.data
  } finally {
    clearTimeout(timer)
  }
}

export default function MetroFareScreen() {
  const [from, setFrom] = useState('Guindy')
  const [to, setTo] = useState('Airport')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  async function calculate(fromText = from, toText = to) {
    setLoading(true); setError(null); setResult(null)
    try {
      setResult(await fetchJourney(fromText, toText))
    } catch (e) {
      // e.code is one of: MISSING_PARAMETER, STATION_NOT_FOUND, STATION_AMBIGUOUS, SAME_STATION,
      // BAD_TIME, BAD_DAY, RATE_LIMITED ... ; network failures have no code.
      setError({ code: e.code, message: e.name === 'AbortError' ? 'The server took too long. Try again.' : e.message, details: e.details })
    } finally {
      setLoading(false)
    }
  }

  return (
    <SafeAreaView style={s.screen}>
      <Text style={s.title}>Chennai Metro</Text>
      <TextInput style={s.input} value={from} onChangeText={setFrom} placeholder="From station" autoCapitalize="words" />
      <TextInput style={s.input} value={to} onChangeText={setTo} placeholder="To station" autoCapitalize="words" />
      <Button title="Get time & fare" onPress={() => calculate()} disabled={loading || !from.trim() || !to.trim()} />

      {loading && <ActivityIndicator style={{ marginTop: 16 }} />}

      {result && (
        <View style={s.card}>
          <Text style={s.big}>{result.time_min} min</Text>
          <Text style={s.big}>Rs {result.fare.token}</Text>
          <Text>Smart Card / QR: Rs {result.fare.smart_card}</Text>
          <Text>{result.stops} stops · {result.distance_km} km</Text>
          <Text>{result.legs.map(l => l.line_name).join(' → ')}</Text>
          {result.interchanges.map(i => <Text key={i.station}>Change at {i.station}</Text>)}
          <Text style={s.small}>Time is an estimate. Wait for train ≈ {result.wait_min} min.</Text>
        </View>
      )}

      {error && (
        <View style={s.card}>
          <Text style={s.err}>{error.message}</Text>
          {/* the API sends the matching stations when a name is ambiguous - let the user pick one */}
          {error.code === 'STATION_AMBIGUOUS' && error.details?.candidates?.map(name => (
            <TouchableOpacity key={name} onPress={() => {
              const [f, t] = error.details.which === 'from' ? [name, to] : [from, name]
              setFrom(f); setTo(t); calculate(f, t)
            }}>
              <Text style={s.link}>{name}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, padding: 20, paddingTop: 60 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 16 },
  input: { borderWidth: 1, borderColor: '#bbb', borderRadius: 8, padding: 10, marginBottom: 10 },
  card: { marginTop: 20, padding: 16, borderRadius: 10, backgroundColor: '#f2f4f7' },
  big: { fontSize: 22, fontWeight: '700' },
  small: { marginTop: 8, color: '#666', fontSize: 12 },
  err: { color: '#b00020', fontWeight: '600' },
  link: { color: '#0a58ca', paddingVertical: 6, fontSize: 16 }
})
