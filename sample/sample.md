# Planetary orbits

Long documents are tiring when your eyes keep jumping between lines. Spotlight keeps one line bright at a fixed height and fades everything around it, so your eyes stay still while the text moves past. Press `j` to move one line down and `k` to move one line up.

## Kepler's three laws

Early in the seventeenth century, Johannes Kepler worked through years of careful observations of Mars and found that the planets do not move on circles. His first law says that each planet moves on an ellipse with the Sun at one focus. The other focus is empty, and the long axis of the ellipse has half-length $a$, called the semi-major axis.

![An elliptical orbit with the Sun at one focus](orbit.svg)

The shape of an ellipse is described by its eccentricity $e$, a number between $0$ and $1$. A circle has $e = 0$, and the orbit grows longer and thinner as $e$ approaches $1$. The distance from the Sun at any point of the orbit is

$$
r(\theta) = \frac{a\,(1 - e^{2})}{1 + e\cos\theta}
$$

where $\theta$ is the angle measured from the point of closest approach. Earth's orbit has $e \approx 0.017$, so it is very close to a circle, while many comets have eccentricities above $0.9$.

The second law says that the line joining a planet to the Sun sweeps out equal areas in equal times. A planet therefore moves fastest near the Sun and slowest at the far end of its orbit. The third law links the size of the orbit to the time $T$ it takes to go around once:

$$
T^{2} = \frac{4\pi^{2}}{G M}\, a^{3}
$$

Here $G$ is the gravitational constant and $M$ is the mass of the Sun. Measured in years and astronomical units, the law becomes simply $T^2 = a^3$, so a planet four times as far from the Sun as Earth takes eight years to complete one orbit.

Isaac Newton later showed that all three laws follow from a single idea: a force of gravity that weakens with the square of the distance. Kepler's laws were no longer just patterns in the data but consequences of one physical principle.
