# Reported API paths

REPORTED from E-01, without raw requests, timestamps or firmware identity; no calls made this session. Methods for the first six were reported as GET; methods for the final three are UNKNOWN. All authentication, schema, error codes, permissions and actual behavior are UNKNOWN. GET alone does not establish semantic safety.

| Path | Method |
|---|---|
| /web/v1/startup/webui/visibilityinfo | GET |
| /web/v1/setting/deviceinfo | GET |
| /web/v1/setting/network/wirelessnetworksetting/preferredmode | GET |
| /web/v1/setting/network/wirelessnetworksetting/workmode | GET |
| /web/v1/setting/network/plmnconfig | GET |
| /web/v1/setting/system/devicemanagement/config | GET |
| /web/v1/setting/system/ping | UNKNOWN |
| /web/v1/setting/system/ddns | UNKNOWN |
| /web/v1/setting/system/iperf/config | UNKNOWN |

This is not a complete catalog. A path in frontend code is not proof of backend implementation or access. Diagnostics may cause side effects and must not be assumed safe.
