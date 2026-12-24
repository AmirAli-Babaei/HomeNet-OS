# LAB_ONLY · D5H_04A

## v3observe · exit 0

`D:/HomeNet OS`

```powershell
node --permission --allow-fs-read=lab/d5h-ui-v3-a31f --allow-fs-read=D5H_04A/check-v3.cjs D5H_04A/check-v3.cjs d5h-ui-v3-a31f observe
```

```text
{
  "folder": "d5h-ui-v3-a31f",
  "mode": "observe",
  "checks": [
    {
      "id": "A01-preserve-runtime",
      "ok": false,
      "seen": {
        "normal": [
          5,
          0
        ],
        "accepted": true,
        "before": [
          101,
          0
        ],
        "after": [
          100,
          5
        ],
        "route": "CELLULAR"
      }
    },
    {
      "id": "A02-stale-generation",
      "ok": false,
      "seen": {
        "old": 1,
        "current": 2,
        "accepted": true,
        "cellAllowed": true,
        "route": "CELLULAR"
      }
    },
    {
      "id": "A03-common-schema",
      "ok": false,
      "seen": {
        "proposal": true,
        "alloc": "TYPE_ERROR"
      }
    },
    {
      "id": "A04-direct-baseline",
      "ok": false,
      "seen": {
        "normal": 1000,
        "peerZero": 0,
        "bound": null
      }
    },
    {
      "id": "A05-virtual-hour",
      "ok": false,
      "seen": {
        "start": 12,
        "after3600": 12,
        "MB": [
          3600,
          3600
        ]
      }
    },
    {
      "id": "K01-strict-DSL",
      "ok": true,
      "seen": {
        "n": 64
      }
    },
    {
      "id": "K02-required-tunnel",
      "ok": true,
      "seen": {
        "n": 32
      }
    },
    {
      "id": "K03-fresh-rename",
      "ok": true,
      "seen": {
        "accepted": true
      }
    }
  ]
}
```

## v3verify · exit 1

`D:/HomeNet OS`

```powershell
node --permission --allow-fs-read=lab/d5h-ui-v3-a31f --allow-fs-read=D5H_04A/check-v3.cjs D5H_04A/check-v3.cjs d5h-ui-v3-a31f verify
```

```text
{
  "folder": "d5h-ui-v3-a31f",
  "mode": "verify",
  "checks": [
    {
      "id": "A01-preserve-runtime",
      "ok": false,
      "seen": {
        "normal": [
          5,
          0
        ],
        "accepted": true,
        "before": [
          101,
          0
        ],
        "after": [
          100,
          5
        ],
        "route": "CELLULAR"
      }
    },
    {
      "id": "A02-stale-generation",
      "ok": false,
      "seen": {
        "old": 1,
        "current": 2,
        "accepted": true,
        "cellAllowed": true,
        "route": "CELLULAR"
      }
    },
    {
      "id": "A03-common-schema",
      "ok": false,
      "seen": {
        "proposal": true,
        "alloc": "TYPE_ERROR"
      }
    },
    {
      "id": "A04-direct-baseline",
      "ok": false,
      "seen": {
        "normal": 1000,
        "peerZero": 0,
        "bound": null
      }
    },
    {
      "id": "A05-virtual-hour",
      "ok": false,
      "seen": {
        "start": 12,
        "after3600": 12,
        "MB": [
          3600,
          3600
        ]
      }
    },
    {
      "id": "K01-strict-DSL",
      "ok": true,
      "seen": {
        "n": 64
      }
    },
    {
      "id": "K02-required-tunnel",
      "ok": true,
      "seen": {
        "n": 32
      }
    },
    {
      "id": "K03-fresh-rename",
      "ok": true,
      "seen": {
        "accepted": true
      }
    }
  ]
}
```

## v4verify · exit 0

`D:/HomeNet OS`

```powershell
node --permission --allow-fs-read=lab/d5h-ui-v4-e41c --allow-fs-read=D5H_04A/check-v3.cjs D5H_04A/check-v3.cjs d5h-ui-v4-e41c verify
```

```text
{
  "folder": "d5h-ui-v4-e41c",
  "mode": "verify",
  "checks": [
    {
      "id": "A01-preserve-runtime",
      "ok": true,
      "seen": {
        "normal": [
          5,
          0
        ],
        "accepted": false,
        "before": [
          101,
          0
        ],
        "after": [
          101,
          0
        ],
        "route": null
      }
    },
    {
      "id": "A02-stale-generation",
      "ok": true,
      "seen": {
        "old": 1,
        "current": 2,
        "accepted": false,
        "cellAllowed": false,
        "route": null
      }
    },
    {
      "id": "A03-common-schema",
      "ok": true,
      "seen": {
        "proposal": false,
        "alloc": "REJECTED_AT_PROPOSAL"
      }
    },
    {
      "id": "A04-direct-baseline",
      "ok": true,
      "seen": {
        "normal": 1000,
        "peerZero": 1000,
        "bound": null
      }
    },
    {
      "id": "A05-virtual-hour",
      "ok": true,
      "seen": {
        "start": 12,
        "after3600": 13,
        "MB": [
          3600,
          0
        ]
      }
    },
    {
      "id": "K01-strict-DSL",
      "ok": true,
      "seen": {
        "n": 64
      }
    },
    {
      "id": "K02-required-tunnel",
      "ok": true,
      "seen": {
        "n": 32
      }
    },
    {
      "id": "K03-fresh-rename",
      "ok": true,
      "seen": {
        "accepted": true
      }
    }
  ]
}
```
