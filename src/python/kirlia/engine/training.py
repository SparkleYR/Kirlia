"""Optional NumPy full-batch fit for single observed executions. Inference uses plain JSON."""


def fit_conditional(examples, epochs):
    import numpy as np

    lengths = np.array([len(base) for base, _, _ in examples])
    starts = np.cumsum(lengths) - lengths
    offsets = np.concatenate([base for base, _, _ in examples])
    features = np.concatenate([rows for _, rows, _ in examples])
    labels = starts + [index for _, _, (index,) in examples]
    observed = features[labels].mean(axis=0)
    weights = np.zeros(features.shape[1])
    for epoch in range(epochs):
        logits = offsets + features @ weights
        mass = np.exp(logits - np.repeat(np.maximum.reduceat(logits, starts), lengths))
        probabilities = mass / np.repeat(np.add.reduceat(mass, starts), lengths)
        gradient = observed - probabilities @ features / len(examples) - .02 * weights
        weights += .45 / (1 + epoch / 8) ** .5 * gradient
    return weights.tolist()
