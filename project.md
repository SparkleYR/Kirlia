# Kirlia project notes

The current priority is a live Android Pokémon Champions **VGC Doubles** assistant. See
[README.md](README.md), the [28 October audit](docs/PROJECT_AUDIT_2026-10-28.md),
and the [VGC roadmap](docs/VGC_ROADMAP.md). The active runtime uses the pinned
Showdown Champions backend for live partial-position analysis and research; USB recognition, an observed effect ledger, dated set priors and an evaluated replay baseline drive suggestions. See [model details](docs/LIVE_MODELS.md). The C++ Singles prototype and old implementation plan
are retained for historical research.

## Historical Linux GPU troubleshooting notes

Enable NVIDIA persistence mode:

```shell
sudo nvidia-smi -pm 1
```

Select GPU 0 if a training script cannot find the intended GPU:

```shell
CUDA_VISIBLE_DEVICES=0 python my_training_script.py
```

These are Linux shell examples, not a validated Kirlia training procedure.
