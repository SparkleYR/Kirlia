"""Resolve a visible form's registered identity, not merely its species family."""


def registered_source(advisor, mon):
    row = advisor.data['species'][mon]
    if not row.get('isMega'):
        return mon
    catalog = getattr(advisor, 'catalog', None)
    if catalog is not None:
        form = catalog.species.get(mon, {})
        # activation_from is the pinned exact registered source, unlike the
        # shared baseSpecies family (e.g. three different Tatsugiri styles).
        origins = tuple(source for source in form.get('activation_from', ())
                        if source in advisor.data['species'])
        if len(origins) == 1:
            return origins[0]
        # Do not silently coerce an ambiguous Mega into a preview identity.
        return mon
    # Older non-M-D advisors do not carry the pinned M-D catalog; preserve
    # their prior family fallback rather than introduce unsupported lineage.
    return ''.join(c.lower() for c in row.get('baseSpecies', '') if c.isalnum()) or mon
