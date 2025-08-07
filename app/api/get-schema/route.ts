import { type NextRequest, NextResponse } from "next/server"

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const actorId = searchParams.get("actorId") // This is the 'username~actor-name' format

    // Get API token from Authorization header
    const authHeader = request.headers.get("Authorization")
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Authorization header with Bearer token is required" }, { status: 401 })
    }
    const apiToken = authHeader.substring(7) // Remove "Bearer "

    if (!actorId) {
      return NextResponse.json({ error: "Actor ID is required" }, { status: 400 })
    }

    const decodedActorId = decodeURIComponent(actorId)
    console.log(`Backend: Starting schema fetch for actor ID: ${decodedActorId}`)

    // Step 1: Fetch actor metadata to get build information
    let actorMetadata: any = null
    const metadataUrls = [
      `https://api.apify.com/v2/acts/${decodedActorId}`,
      `https://api.apify.com/v2/store/acts/${decodedActorId}`,
    ]

    for (const metadataUrl of metadataUrls) {
      console.log(`Backend: Trying to fetch actor metadata from: ${metadataUrl}`)
      try {
        const response = await fetch(metadataUrl, {
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
        })

        if (response.ok) {
          const data = await response.json()
          actorMetadata = data.data
          console.log(`Backend: Successfully fetched actor metadata from: ${metadataUrl}`)
          console.log(`Backend: Actor metadata:`, JSON.stringify(actorMetadata, null, 2))
          break
        } else {
          const responseText = await response.text()
          console.warn(`Backend: Failed to fetch metadata from ${metadataUrl}: ${response.status} - ${responseText}`)
        }
      } catch (error) {
        console.error(`Backend: Error fetching metadata from ${metadataUrl}:`, error)
      }
    }

    if (!actorMetadata) {
      return NextResponse.json({ 
        error: "Could not fetch actor metadata. Please check the actor ID and your API permissions.",
        debug: { actorId: decodedActorId, attemptedUrls: metadataUrls }
      }, { status: 404 })
    }

    // Step 2: Try multiple approaches to get build ID and schema
    const buildApproaches = []

    // Approach 1: Tagged builds (production)
    if (actorMetadata.taggedBuilds && Object.keys(actorMetadata.taggedBuilds).length > 0) {
      Object.entries(actorMetadata.taggedBuilds).forEach(([tag, build]: [string, any]) => {
        buildApproaches.push({
          source: `taggedBuilds.${tag}`,
          buildId: build.buildId,
          buildNumber: build.buildNumber
        })
      })
    }

    // Approach 2: Latest build
    if (actorMetadata.latestBuild) {
      buildApproaches.push({
        source: "latestBuild",
        buildId: actorMetadata.latestBuild.buildId,
        buildNumber: actorMetadata.latestBuild.buildNumber
      })
    }

    // Approach 3: Try to get builds from builds endpoint
    try {
      const buildsUrl = `https://api.apify.com/v2/acts/${decodedActorId}/builds`
      console.log(`Backend: Fetching builds list from: ${buildsUrl}`)
      
      const buildsResponse = await fetch(buildsUrl, {
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
      })

      if (buildsResponse.ok) {
        const buildsData = await buildsResponse.json()
        console.log(`Backend: Builds data:`, JSON.stringify(buildsData, null, 2))
        
        if (buildsData.data && buildsData.data.items && buildsData.data.items.length > 0) {
          // Add the most recent builds to our approaches
          buildsData.data.items.slice(0, 3).forEach((build: any, index: number) => {
            buildApproaches.push({
              source: `builds[${index}]`,
              buildId: build.id,
              buildNumber: build.buildNumber,
              status: build.status
            })
          })
        }
      }
    } catch (error) {
      console.warn(`Backend: Could not fetch builds list:`, error)
    }

    console.log(`Backend: Found ${buildApproaches.length} build approaches:`, buildApproaches)

    if (buildApproaches.length === 0) {
      const fallbackSchema = {
        type: "object",
        title: `Input for ${actorMetadata.title || actorMetadata.name}`,
        description: `This actor doesn't have any builds available. Actor: ${actorMetadata.username}/${actorMetadata.name}`,
        properties: {
          customInput: {
            type: "string",
            title: "Custom JSON Input",
            description: "Enter your input as JSON string (e.g., {\"key\": \"value\"})",
            default: "{}"
          }
        }
      }
      
      return NextResponse.json({ 
        schema: fallbackSchema, 
        isFallback: true,
        debug: {
          actorMetadata: {
            id: actorMetadata.id,
            name: actorMetadata.name,
            username: actorMetadata.username,
            title: actorMetadata.title,
            taggedBuilds: actorMetadata.taggedBuilds,
            latestBuild: actorMetadata.latestBuild
          },
          reason: "No builds found",
          buildApproaches
        }
      })
    }

    // Step 3: Try to fetch schema from each build approach
    let schema: any = null
    let successfulApproach: any = null
    let allAttempts: any[] = []

    for (const approach of buildApproaches) {
      const schemaUrl = `https://api.apify.com/v2/actor-builds/${approach.buildId}/input-schema`
      console.log(`Backend: Trying schema from ${approach.source} (build ${approach.buildId}): ${schemaUrl}`)

      try {
        const schemaResponse = await fetch(schemaUrl, {
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
        })

        const attempt = {
          approach: approach.source,
          buildId: approach.buildId,
          url: schemaUrl,
          status: schemaResponse.status,
          success: schemaResponse.ok
        }

        if (schemaResponse.ok) {
          const fetchedSchema = await schemaResponse.json()
          console.log(`Backend: Successfully fetched schema from ${approach.source}:`, JSON.stringify(fetchedSchema, null, 2))
          
          if (fetchedSchema && typeof fetchedSchema === "object" && Object.keys(fetchedSchema).length > 0) {
            schema = fetchedSchema
            successfulApproach = approach
            attempt.schemaKeys = Object.keys(fetchedSchema)
            allAttempts.push(attempt)
            break
          } else {
            attempt.reason = "Schema is empty or invalid"
            console.warn(`Backend: Schema from ${approach.source} is empty or invalid`)
          }
        } else {
          const responseText = await schemaResponse.text()
          attempt.responseText = responseText
          console.warn(`Backend: Failed to fetch schema from ${approach.source}: ${schemaResponse.status} - ${responseText}`)
        }

        allAttempts.push(attempt)
      } catch (error) {
        const attempt = {
          approach: approach.source,
          buildId: approach.buildId,
          url: schemaUrl,
          error: error instanceof Error ? error.message : 'Unknown error',
          success: false
        }
        allAttempts.push(attempt)
        console.error(`Backend: Error fetching schema from ${approach.source}:`, error)
      }
    }

    // If we found a valid schema, return it
    if (schema && successfulApproach) {
      return NextResponse.json({ 
        schema,
        debug: {
          actorMetadata: {
            id: actorMetadata.id,
            name: actorMetadata.name,
            username: actorMetadata.username,
            title: actorMetadata.title
          },
          successfulApproach,
          allAttempts,
          success: true
        }
      })
    }

    // If no schema found, provide fallback with detailed debug info
    const fallbackSchema = {
      type: "object",
      title: `Input for ${actorMetadata.title || actorMetadata.name}`,
      description: `Could not retrieve input schema from any build. Actor: ${actorMetadata.username}/${actorMetadata.name}`,
      properties: {
        url: {
          type: "string",
          title: "URL",
          description: "Enter the URL you want to process",
          default: "https://www.apify.com/"
        },
        customInput: {
          type: "string",
          title: "Additional JSON Input (optional)",
          description: "Enter any additional parameters as JSON string",
          default: "{}"
        }
      },
      required: ["url"]
    }
    
    return NextResponse.json({ 
      schema: fallbackSchema, 
      isFallback: true,
      debug: {
        actorMetadata: {
          id: actorMetadata.id,
          name: actorMetadata.name,
          username: actorMetadata.username,
          title: actorMetadata.title,
          taggedBuilds: actorMetadata.taggedBuilds,
          latestBuild: actorMetadata.latestBuild
        },
        buildApproaches,
        allAttempts,
        reason: "No valid schema found in any build"
      }
    })

  } catch (error) {
    console.error("Backend: Error in get-schema route:", error)
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to fetch actor schema due to an unexpected error.",
        debug: {
          errorType: error instanceof Error ? error.constructor.name : 'Unknown',
          errorMessage: error instanceof Error ? error.message : 'Unknown error'
        }
      },
      { status: 500 },
    )
  }
}
