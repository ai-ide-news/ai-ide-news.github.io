-- One vote per (item, voter). `net` is an HMAC of the network address, never the address itself.
CREATE TABLE votes (
  key TEXT NOT NULL,
  voter TEXT NOT NULL,
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  net TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (key, voter)
);
CREATE INDEX votes_key_net ON votes (key, net);

-- Per-item totals, maintained by the triggers below so reads never scan votes.
CREATE TABLE totals (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  sum INTEGER NOT NULL
);

CREATE TABLE write_log (
  net TEXT NOT NULL,
  hour INTEGER NOT NULL,
  writes INTEGER NOT NULL,
  PRIMARY KEY (net, hour)
);
CREATE INDEX write_log_hour ON write_log (hour);

CREATE TRIGGER votes_added AFTER INSERT ON votes
BEGIN
  INSERT INTO totals (key, count, sum) VALUES (NEW.key, 1, NEW.stars)
  ON CONFLICT (key) DO UPDATE SET count = count + 1, sum = sum + NEW.stars;
END;

CREATE TRIGGER votes_changed AFTER UPDATE OF stars ON votes
BEGIN
  UPDATE totals SET sum = sum - OLD.stars + NEW.stars WHERE key = NEW.key;
END;

CREATE TRIGGER votes_removed AFTER DELETE ON votes
BEGIN
  UPDATE totals SET count = count - 1, sum = sum - OLD.stars WHERE key = OLD.key;
  DELETE FROM totals WHERE key = OLD.key AND count <= 0;
END;
