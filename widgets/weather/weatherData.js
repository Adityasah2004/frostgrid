import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import { DEFAULT_BG_COLOR } from '../../utils/widgetUtils.js';

export const FALLBACK_LOCATION = 'London';

const WEATHER_CODE_CLEAR = 1000;
const WEATHER_CODE_PARTLY_CLOUDY = 1003;
const WEATHER_CODE_CLOUDY_1 = 1006;
const WEATHER_CODE_CLOUDY_2 = 1009;
const WEATHER_CODE_FOG_GROUP = [1030, 1039, 1042, 1135, 1147];
const WEATHER_CODE_DUST_GROUP = [1015, 1018, 1021, 1024, 1027, 1033, 1036, 1045, 1048];
const WEATHER_CODE_SLEET_GROUP = [1198, 1201];
const WEATHER_CODE_HAIL_GROUP = [1237, 1261, 1264];
const WEATHER_CODE_RAIN_GROUP = [1063, 1072, 1150, 1153, 1168, 1171, 1180, 1183, 1186, 1189, 1192, 1195];
const WEATHER_CODE_THUNDERSTORMS_GROUP = [1087, 1273, 1276, 1279, 1282];
const WEATHER_CODE_SNOW_BLIZZARD = 1117;
const WEATHER_CODE_SNOW_GROUP = [1066, 1114, 1210, 1213, 1219, 1222, 1225];

// Resolves code or text description to a standard WeatherAPI condition code.
function resolveConditionCode(code, text = '') {
    if (typeof code === 'number' && code > 0) return code;
    const lower = (text || '').toLowerCase();
    if (lower.includes('clear') || lower.includes('sun')) return WEATHER_CODE_CLEAR;
    if (lower.includes('partly')) return WEATHER_CODE_PARTLY_CLOUDY;
    if (lower.includes('cloud') || lower.includes('overcast')) return WEATHER_CODE_CLOUDY_1;
    if (lower.includes('fog') || lower.includes('mist')) return WEATHER_CODE_FOG_GROUP[0];
    if (lower.includes('dust') || lower.includes('sand')) return WEATHER_CODE_DUST_GROUP[0];
    if (lower.includes('sleet') || lower.includes('freezing')) return WEATHER_CODE_SLEET_GROUP[0];
    if (lower.includes('hail')) return WEATHER_CODE_HAIL_GROUP[0];
    if (lower.includes('rain') || lower.includes('drizzle') || lower.includes('shower')) return WEATHER_CODE_RAIN_GROUP[0];
    if (lower.includes('thunder') || lower.includes('storm')) return WEATHER_CODE_THUNDERSTORMS_GROUP[0];
    if (lower.includes('blizzard')) return WEATHER_CODE_SNOW_BLIZZARD;
    if (lower.includes('snow') || lower.includes('flurry')) return WEATHER_CODE_SNOW_GROUP[0];
    return WEATHER_CODE_CLEAR;
}

export function getWeatherAssets(extensionPath, code, isDay, folderName = '3x3', text = '') {
    const effectiveCode = resolveConditionCode(code, text);
    const timeOfDay = isDay ? 'day' : 'night';

    const assets = {
        iconPath: `${extensionPath}/assets/weather/icons/wi_clear-${timeOfDay}.svg`,
        bgStart: DEFAULT_BG_COLOR,
        bgEnd: DEFAULT_BG_COLOR,
        bgImagePath: '',
    };

    const getImgPath = (name) => `${extensionPath}/assets/weather/${folderName}/${name}-${timeOfDay}.png`;
    const getIconPath = (name) => `${extensionPath}/assets/weather/icons/wi_${name}.svg`;

    if (effectiveCode === WEATHER_CODE_CLEAR) {
        assets.iconPath = isDay ? getIconPath('clear-day') : getIconPath('clear-night');
        assets.bgStart = isDay ? '#2b84d4' : '#121e33';
        assets.bgEnd = isDay ? '#1a5a9e' : '#0a1221';
        assets.bgImagePath = getImgPath('clear');
    } else if (effectiveCode === WEATHER_CODE_PARTLY_CLOUDY) {
        assets.iconPath = isDay ? getIconPath('partly-cloudy-day') : getIconPath('partly-cloudy-night');
        assets.bgStart = isDay ? '#5b8cbd' : '#25354a';
        assets.bgEnd = isDay ? '#3d6a94' : '#152335';
        assets.bgImagePath = getImgPath('partly-cloudy');
    } else if (effectiveCode === WEATHER_CODE_CLOUDY_1 || effectiveCode === WEATHER_CODE_CLOUDY_2) {
        assets.iconPath = getIconPath('cloudy');
        assets.bgStart = isDay ? '#121D2B' : '#14181a';
        assets.bgEnd = isDay ? '#1a2a3d' : '#0c0f12';
        assets.bgImagePath = getImgPath('cloudy');
    } else if (WEATHER_CODE_FOG_GROUP.includes(effectiveCode)) {
        assets.iconPath = getIconPath('fog');
        assets.bgStart = isDay ? '#a1aba3' : '#3c403e';
        assets.bgEnd = isDay ? '#7a8480' : '#252825';
        assets.bgImagePath = getImgPath('fog');
    } else if (WEATHER_CODE_DUST_GROUP.includes(effectiveCode)) {
        assets.iconPath = getIconPath('dust');
        assets.bgStart = isDay ? '#c2a884' : '#4a3d2c';
        assets.bgEnd = isDay ? '#a08460' : '#302618';
        assets.bgImagePath = getImgPath('sandstorm');
    } else if (WEATHER_CODE_SLEET_GROUP.includes(effectiveCode)) {
        assets.iconPath = getIconPath('sleet');
        assets.bgStart = isDay ? '#5a8f9c' : '#1d343b';
        assets.bgEnd = isDay ? '#3d6e78' : '#112126';
        assets.bgImagePath = getImgPath('freezing-rain');
    } else if (WEATHER_CODE_HAIL_GROUP.includes(effectiveCode)) {
        assets.iconPath = getIconPath('hail');
        assets.bgStart = isDay ? '#7b8c9c' : '#212a33';
        assets.bgEnd = isDay ? '#5a6b7a' : '#131a22';
        assets.bgImagePath = getImgPath('hail');
    } else if (WEATHER_CODE_RAIN_GROUP.includes(effectiveCode)) {
        assets.iconPath = getIconPath('rain');
        assets.bgStart = isDay ? '#121D2B' : '#14181a';
        assets.bgEnd = isDay ? '#1a2a3d' : '#0c0f12';
        assets.bgImagePath = getImgPath('rain');
    } else if (WEATHER_CODE_THUNDERSTORMS_GROUP.includes(effectiveCode)) {
        assets.iconPath = getIconPath('thunderstorms');
        assets.bgStart = '#232533';
        assets.bgEnd = '#151622';
        assets.bgImagePath = getImgPath('storm');
    } else if (effectiveCode === WEATHER_CODE_SNOW_BLIZZARD) {
        assets.iconPath = getIconPath('snow');
        assets.bgStart = isDay ? '#b8d6eb' : '#465661';
        assets.bgEnd = isDay ? '#8bb5d0' : '#2e3b44';
        assets.bgImagePath = getImgPath('blizzard');
    } else if (WEATHER_CODE_SNOW_GROUP.includes(effectiveCode)) {
        assets.iconPath = getIconPath('snow');
        assets.bgStart = isDay ? '#8dafc4' : '#243a4a';
        assets.bgEnd = isDay ? '#6d92a8' : '#162633';
        assets.bgImagePath = getImgPath('snow');
    }

    if (!GLib.file_test(assets.iconPath, GLib.FileTest.EXISTS)) {
        assets.iconPath = `${extensionPath}/assets/weather/icons/wi_clear-${timeOfDay}.svg`;
    }

    if (assets.bgImagePath && !GLib.file_test(assets.bgImagePath, GLib.FileTest.EXISTS))
        assets.bgImagePath = '';

    return assets;
}

export function getWmoConditionText(code) {
    switch (code) {
        case 0: return 'Sunny';
        case 1: return 'Mainly Clear';
        case 2: return 'Partly Cloudy';
        case 3: return 'Overcast';
        case 45: case 48: return 'Foggy';
        case 51: case 53: case 55: return 'Drizzle';
        case 56: case 57: return 'Freezing Drizzle';
        case 61: case 63: case 65: return 'Rain';
        case 66: case 67: return 'Freezing Rain';
        case 71: case 73: case 75: return 'Snow';
        case 77: return 'Snow Grains';
        case 80: case 81: case 82: return 'Rain Showers';
        case 85: case 86: return 'Snow Showers';
        case 95: case 96: case 99: return 'Thunderstorm';
        default: return 'Clear';
    }
}

export function wmoToWeatherApiCode(wmo) {
    if (wmo === 0) return 1000;
    if (wmo === 1 || wmo === 2) return 1003;
    if (wmo === 3) return 1006;
    if (wmo === 45 || wmo === 48) return 1030;
    if (wmo >= 51 && wmo <= 57) return 1153;
    if (wmo >= 61 && wmo <= 67) return 1189;
    if (wmo >= 71 && wmo <= 77) return 1213;
    if (wmo >= 80 && wmo <= 82) return 1240;
    if (wmo >= 85 && wmo <= 86) return 1255;
    if (wmo >= 95) return 1087;
    return 1000;
}

export async function fetchJson(session, url) {
    const message = Soup.Message.new('GET', url);
    const bytes = await new Promise((resolve, reject) => session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, null, (s, res) => {
        try { resolve(s.send_and_read_finish(res)); } catch (e) { reject(e); }
    }));
    if (message.status_code !== 200) throw new Error(`HTTP ${message.status_code}`);
    return JSON.parse(new TextDecoder().decode(bytes.get_data()));
}

// Where each city is, for as long as the extension runs.
const PLACES = new Map();

export async function geocode(session, name) {
    if (!PLACES.has(name)) {
        const json = await fetchJson(session, `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=en&format=json`);
        if (!json.results?.length) throw new Error(`no such place: ${name}`);
        PLACES.set(name, json.results[0]);
    }
    return PLACES.get(name);
}

export function clearGeocodeCache() {
    PLACES.clear();
}
